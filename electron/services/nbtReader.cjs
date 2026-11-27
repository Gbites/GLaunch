const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// Minimal binary NBT reader for Minecraft servers.dat and level.dat
function readNbt(buffer) {
  let offset = 0;

  const ensure = (n) => {
    if (offset + n > buffer.length) throw new Error('Unexpected end of NBT');
  };

  const readByte = () => { ensure(1); const v = buffer.readInt8(offset); offset += 1; return v; };
  const readUShort = () => { ensure(2); const v = buffer.readUInt16BE(offset); offset += 2; return v; };
  const readShort = () => { ensure(2); const v = buffer.readInt16BE(offset); offset += 2; return v; };
  const readInt = () => { ensure(4); const v = buffer.readInt32BE(offset); offset += 4; return v; };
  const readLong = () => { ensure(8); const v = Number(buffer.readBigInt64BE(offset)); offset += 8; return v; };
  const readFloat = () => { ensure(4); const v = buffer.readFloatBE(offset); offset += 4; return v; };
  const readDouble = () => { ensure(8); const v = buffer.readDoubleBE(offset); offset += 8; return v; };
  const readString = () => {
    const len = readUShort();
    ensure(len);
    const s = buffer.subarray(offset, offset + len).toString('utf8');
    offset += len;
    return s;
  };

  const readPayload = (tagType) => {
    switch (tagType) {
      case 0: return null;
      case 1: return readByte();
      case 2: return readShort();
      case 3: return readInt();
      case 4: return readLong();
      case 5: return readFloat();
      case 6: return readDouble();
      case 7: {
        const len = readInt();
        ensure(len);
        const arr = buffer.subarray(offset, offset + len);
        offset += len;
        return arr;
      }
      case 8: return readString();
      case 9: {
        const elemType = readByte();
        const len = readInt();
        const list = [];
        for (let i = 0; i < len; i++) list.push(readPayload(elemType));
        return list;
      }
      case 10: {
        const obj = {};
        while (offset < buffer.length) {
          const nextType = readByte();
          if (nextType === 0) break;
          const key = readString();
          obj[key] = readPayload(nextType);
        }
        return obj;
      }
      case 11: {
        const len = readInt();
        const arr = [];
        for (let i = 0; i < len; i++) arr.push(readInt());
        return arr;
      }
      case 12: {
        const len = readInt();
        const arr = [];
        for (let i = 0; i < len; i++) arr.push(readLong());
        return arr;
      }
      default:
        throw new Error(`Unsupported NBT tag ${tagType}`);
    }
  };

  const rootType = readByte();
  if (rootType === 0) return {};
  readString(); // root name
  return readPayload(rootType);
}

function readGzippedOrRawNbt(filePath) {
  const raw = fs.readFileSync(filePath);
  // Gzip magic bytes: 1f 8b
  const buf = raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b
    ? zlib.gunzipSync(raw)
    : raw;
  return readNbt(buf);
}

function listQuickPlayTargets(gameDir) {
  const worlds = [];
  const servers = [];

  if (!gameDir || !fs.existsSync(gameDir)) {
    return { worlds, servers };
  }

  // Scan saves/*/level.dat
  const savesDir = path.join(gameDir, 'saves');
  if (fs.existsSync(savesDir)) {
    for (const entry of fs.readdirSync(savesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const levelPath = path.join(savesDir, entry.name, 'level.dat');
      if (!fs.existsSync(levelPath)) continue;
      try {
        const nbt = readGzippedOrRawNbt(levelPath);
        const data = nbt.Data || nbt;
        const stat = fs.statSync(levelPath);
        worlds.push({
          folder: entry.name,
          name: data.LevelName || entry.name,
          lastPlayed: Number(data.LastPlayed) || stat.mtimeMs
        });
      } catch {
        worlds.push({
          folder: entry.name,
          name: entry.name,
          lastPlayed: fs.statSync(levelPath).mtimeMs
        });
      }
    }
    worlds.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
  }

  // Parse servers.dat
  const serversPath = path.join(gameDir, 'servers.dat');
  if (fs.existsSync(serversPath)) {
    try {
      const nbt = readGzippedOrRawNbt(serversPath);
      const list = Array.isArray(nbt.servers) ? nbt.servers : [];
      for (const srv of list) {
        if (srv?.ip) {
          servers.push({
            name: srv.name || srv.ip,
            ip: srv.ip
          });
        }
      }
    } catch {
      // Ignore unreadable servers.dat
    }
  }

  return {
    worlds: worlds.slice(0, 12),
    servers: servers.slice(0, 12)
  };
}

module.exports = { readNbt, readGzippedOrRawNbt, listQuickPlayTargets };
