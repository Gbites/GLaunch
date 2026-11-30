use crate::models::{QuickPlayServer, QuickPlayTargets, QuickPlayWorld};
use flate2::read::GzDecoder;
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub enum NbtTag {
    End,
    Byte(i8),
    Short(i16),
    Int(i32),
    Long(i64),
    Float(f32),
    Double(f64),
    ByteArray(Vec<u8>),
    String(String),
    List(Vec<NbtTag>),
    Compound(HashMap<String, NbtTag>),
    IntArray(Vec<i32>),
    LongArray(Vec<i64>),
}

impl NbtTag {
    pub fn as_compound(&self) -> Option<&HashMap<String, NbtTag>> {
        match self {
            NbtTag::Compound(m) => Some(m),
            _ => None,
        }
    }
    pub fn as_str(&self) -> Option<&str> {
        match self {
            NbtTag::String(s) => Some(s.as_str()),
            _ => None,
        }
    }
    pub fn as_long(&self) -> Option<i64> {
        match self {
            NbtTag::Long(n) => Some(*n),
            NbtTag::Int(n) => Some(*n as i64),
            _ => None,
        }
    }
    pub fn as_list(&self) -> Option<&[NbtTag]> {
        match self {
            NbtTag::List(v) => Some(v.as_slice()),
            _ => None,
        }
    }
}

struct Cursor<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> Cursor<'a> {
    fn ensure(&self, n: usize) -> Result<(), String> {
        if self.pos + n > self.buf.len() {
            Err("Unexpected end of NBT stream".to_string())
        } else {
            Ok(())
        }
    }
    fn read_u8(&mut self) -> Result<u8, String> {
        self.ensure(1)?;
        let v = self.buf[self.pos];
        self.pos += 1;
        Ok(v)
    }
    fn read_i8(&mut self) -> Result<i8, String> {
        Ok(self.read_u8()? as i8)
    }
    fn read_u16(&mut self) -> Result<u16, String> {
        self.ensure(2)?;
        let v = u16::from_be_bytes([self.buf[self.pos], self.buf[self.pos + 1]]);
        self.pos += 2;
        Ok(v)
    }
    fn read_i16(&mut self) -> Result<i16, String> {
        Ok(self.read_u16()? as i16)
    }
    fn read_i32(&mut self) -> Result<i32, String> {
        self.ensure(4)?;
        let v = i32::from_be_bytes(self.buf[self.pos..self.pos + 4].try_into().unwrap());
        self.pos += 4;
        Ok(v)
    }
    fn read_i64(&mut self) -> Result<i64, String> {
        self.ensure(8)?;
        let v = i64::from_be_bytes(self.buf[self.pos..self.pos + 8].try_into().unwrap());
        self.pos += 8;
        Ok(v)
    }
    fn read_f32(&mut self) -> Result<f32, String> {
        self.ensure(4)?;
        let v = f32::from_be_bytes(self.buf[self.pos..self.pos + 4].try_into().unwrap());
        self.pos += 4;
        Ok(v)
    }
    fn read_f64(&mut self) -> Result<f64, String> {
        self.ensure(8)?;
        let v = f64::from_be_bytes(self.buf[self.pos..self.pos + 8].try_into().unwrap());
        self.pos += 8;
        Ok(v)
    }
    fn read_str(&mut self) -> Result<String, String> {
        let len = self.read_u16()? as usize;
        self.ensure(len)?;
        let s = String::from_utf8_lossy(&self.buf[self.pos..self.pos + len]).to_string();
        self.pos += len;
        Ok(s)
    }

    fn read_payload(&mut self, tag_id: u8) -> Result<NbtTag, String> {
        match tag_id {
            0 => Ok(NbtTag::End),
            1 => Ok(NbtTag::Byte(self.read_i8()?)),
            2 => Ok(NbtTag::Short(self.read_i16()?)),
            3 => Ok(NbtTag::Int(self.read_i32()?)),
            4 => Ok(NbtTag::Long(self.read_i64()?)),
            5 => Ok(NbtTag::Float(self.read_f32()?)),
            6 => Ok(NbtTag::Double(self.read_f64()?)),
            7 => {
                let len = self.read_i32()?.max(0) as usize;
                self.ensure(len)?;
                let out = self.buf[self.pos..self.pos + len].to_vec();
                self.pos += len;
                Ok(NbtTag::ByteArray(out))
            }
            8 => Ok(NbtTag::String(self.read_str()?)),
            9 => {
                let elem_type = self.read_u8()?;
                let len = self.read_i32()?.max(0) as usize;
                let mut list = Vec::with_capacity(len.min(4096));
                for _ in 0..len {
                    list.push(self.read_payload(elem_type)?);
                }
                Ok(NbtTag::List(list))
            }
            10 => {
                let mut map = HashMap::new();
                while self.pos < self.buf.len() {
                    let next = self.read_u8()?;
                    if next == 0 {
                        break;
                    }
                    let key = self.read_str()?;
                    let val = self.read_payload(next)?;
                    map.insert(key, val);
                }
                Ok(NbtTag::Compound(map))
            }
            11 => {
                let len = self.read_i32()?.max(0) as usize;
                let mut arr = Vec::with_capacity(len.min(4096));
                for _ in 0..len {
                    arr.push(self.read_i32()?);
                }
                Ok(NbtTag::IntArray(arr))
            }
            12 => {
                let len = self.read_i32()?.max(0) as usize;
                let mut arr = Vec::with_capacity(len.min(4096));
                for _ in 0..len {
                    arr.push(self.read_i64()?);
                }
                Ok(NbtTag::LongArray(arr))
            }
            other => Err(format!("Unsupported NBT tag {other}")),
        }
    }
}

pub fn parse_nbt_bytes(raw: &[u8]) -> Result<NbtTag, String> {
    let decompressed;
    let slice = if raw.len() >= 2 && raw[0] == 0x1f && raw[1] == 0x8b {
        let mut gz = GzDecoder::new(raw);
        let mut out = Vec::new();
        gz.read_to_end(&mut out).map_err(|e| format!("gunzip error: {e}"))?;
        decompressed = out;
        decompressed.as_slice()
    } else {
        raw
    };

    let mut cur = Cursor { buf: slice, pos: 0 };
    let root_id = cur.read_u8()?;
    if root_id == 0 {
        return Ok(NbtTag::Compound(HashMap::new()));
    }
    let _root_name = cur.read_str()?;
    cur.read_payload(root_id)
}

fn file_mtime_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn list_quick_play_targets(game_dir: &Path) -> QuickPlayTargets {
    let mut out = QuickPlayTargets::default();
    if !game_dir.exists() {
        return out;
    }

    let saves_dir = game_dir.join("saves");
    if let Ok(entries) = fs::read_dir(&saves_dir) {
        for entry in entries.flatten() {
            if !entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                continue;
            }
            let folder = entry.file_name().to_string_lossy().to_string();
            let level_dat = entry.path().join("level.dat");
            if !level_dat.exists() {
                continue;
            }

            let fallback_mtime = file_mtime_ms(&level_dat);
            let parsed = fs::read(&level_dat).ok().and_then(|b| parse_nbt_bytes(&b).ok());
            if let Some(root) = parsed.as_ref().and_then(|r| r.as_compound()) {
                let data = root.get("Data").and_then(|d| d.as_compound()).unwrap_or(root);
                let name = data
                    .get("LevelName")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or(&folder)
                    .to_string();
                let last_played = data
                    .get("LastPlayed")
                    .and_then(|v| v.as_long())
                    .filter(|&n| n > 0)
                    .map(|n| n as u64)
                    .unwrap_or(fallback_mtime);
                out.worlds.push(QuickPlayWorld { folder, name, last_played });
            } else {
                out.worlds.push(QuickPlayWorld {
                    name: folder.clone(),
                    folder,
                    last_played: fallback_mtime,
                });
            }
        }
        out.worlds.sort_by(|a, b| b.last_played.cmp(&a.last_played));
        out.worlds.truncate(12);
    }

    let servers_dat = game_dir.join("servers.dat");
    if let Ok(bytes) = fs::read(&servers_dat) {
        if let Ok(root) = parse_nbt_bytes(&bytes) {
            if let Some(list) = root.as_compound().and_then(|m| m.get("servers")).and_then(|s| s.as_list()) {
                for item in list {
                    if let Some(srv) = item.as_compound() {
                        if let Some(ip) = srv.get("ip").and_then(|v| v.as_str()) {
                            let name = srv
                                .get("name")
                                .and_then(|v| v.as_str())
                                .filter(|s| !s.is_empty())
                                .unwrap_or(ip);
                            out.servers.push(QuickPlayServer {
                                name: name.to_string(),
                                ip: ip.to_string(),
                            });
                        }
                    }
                }
                out.servers.truncate(12);
            }
        }
    }

    out
}
