/* Export containers written here, no library: a minimal MP4 muxer (ftyp, moov, mdat; H.264 from
   WebCodecs' VideoEncoder, AAC from AudioEncoder) and a GIF89a encoder with its own LZW.
   window.MotionEncode = { mp4(tracks), yuv(rgba, w, h), encoder(settings), Gif(w, h) }. */
(function () {
  "use strict";

  // ------------------------------------------------------------------ bytes
  function u16(n) { return [(n >>> 8) & 255, n & 255]; }
  function u24(n) { return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
  function u32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
  function str(s) { return Array.prototype.map.call(s, function (c) { return c.charCodeAt(0) & 255; }); }
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
  /** A box: type + any mix of byte arrays / Uint8Arrays. */
  function box(type) {
    var parts = Array.prototype.slice.call(arguments, 1), size = 8;
    parts.forEach(function (p) { size += p.length; });
    var out = new Uint8Array(size), o = 0;
    out.set(u32(size), 0); out.set(str(type), 4); o = 8;
    parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }
  function full(type, version, flags) {
    return box.apply(null, [type, [version & 255].concat(u24(flags))].concat(Array.prototype.slice.call(arguments, 3)));
  }
  var MATRIX = [].concat(u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000));

  // ------------------------------------------------------------------ mp4
  /** A picture's RGBA bytes as I420 in BT.709, video range: what an HD film is read as, and what mp4() writes on it. Converted here,
   *  since encoders given RGB choose for themselves (Chrome's on Windows: BT.601, said nowhere in the file). */
  function yuv(rgba, w, h) {
    var out = new Uint8Array(w * h * 3 / 2), u = w * h, v = u + u / 4, row = w * 4;
    for (var i = 0, p = 0; i < w * h; i++, p += 4) out[i] = (11966 * rgba[p] + 40254 * rgba[p + 1] + 4064 * rgba[p + 2] + 16.5 * 65536) >> 16; // shares of 65536
    for (var y = 0; y < h; y += 2) {
      for (var a = y * row, end = a + row; a < end; a += 8) { // the colour of two by two pixels
        var r = rgba[a] + rgba[a + 4] + rgba[a + row] + rgba[a + row + 4], g = rgba[a + 1] + rgba[a + 5] + rgba[a + row + 1] + rgba[a + row + 5],
          b = rgba[a + 2] + rgba[a + 6] + rgba[a + row + 2] + rgba[a + row + 6];
        out[u++] = (-6596 * r - 22189 * g + 28785 * b + 514 * 65536) >> 18; // four pixels' sum, 128.5
        out[v++] = (28785 * r - 26145 * g - 2640 * b + 514 * 65536) >> 18;
      }
    }
    return out;
  }
  /** H.264 and AAC by this window's own encoders, a few pictures at a time (null: none takes these settings). picture(yuv()'s
   *  bytes) and sound(both channels, one after the other) give what came out meanwhile: {video, sound, avcC, asc, muted}.
   *  The same function as plugin.js's, which encodes for a page whose frame has no encoders (a test keeps them the same). */
  async function mp4Encoder({ width, height, fps, bitrate, codecs }) {
    const video = { width, height, bitrate, framerate: fps, avc: { format: 'avc' } }
    const audio = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }
    const takes = (Encoder, config) => Encoder.isConfigSupported(config).then(answer => answer.supported, () => false)
    for (const codec of codecs) if (!video.codec && await takes(VideoEncoder, { ...video, codec })) video.codec = codec
    if (!video.codec) return null
    const hasSound = typeof AudioEncoder === 'function' && await takes(AudioEncoder, audio)
    let made = { video: [], sound: [] }, failed = null, muted = !hasSound, pictures = 0, samples = 0
    const copy = data => new Uint8Array(ArrayBuffer.isView(data) ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.slice(0))
    const output = (kind, config) => (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      made[kind].push({ data, key: chunk.type === 'key', pts: chunk.timestamp })
      if (meta?.decoderConfig?.description) made[config] = copy(meta.decoderConfig.description)
    }
    const seen = new VideoEncoder({ output: output('video', 'avcC'), error: err => { failed = failed || err } })
    const heard = hasSound ? new AudioEncoder({ output: output('sound', 'asc'), error: () => { muted = true } }) : null
    seen.configure(video)
    heard?.configure(audio)
    const take = () => {
      if (failed) throw failed
      const out = { ...made, muted }
      made = { video: [], sound: [] }
      return out
    }
    const room = async encoder => { while (encoder.encodeQueueSize > 4 && !failed) await new Promise(done => setTimeout(done, 2)) }
    const close = why => {
      failed = failed || why || new Error('closed')
      for (const encoder of [seen, heard]) if (encoder && encoder.state !== 'closed') encoder.close()
    }
    return {
      hasSound,
      async picture(planes) {
        if (failed) throw failed
        const frame = new VideoFrame(planes, { format: 'I420', codedWidth: width, codedHeight: height, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
          timestamp: Math.round(pictures * 1e6 / fps), duration: Math.round(1e6 / fps) })
        try { seen.encode(frame, { keyFrame: pictures++ % (fps * 2) === 0 }) } finally { frame.close() }
        await room(seen)
        return take()
      },
      async sound(planes) {
        if (muted) return take()
        const tones = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: planes.length / 2, numberOfChannels: 2, timestamp: Math.round(samples * 1e6 / 48000), data: planes })
        try { heard.encode(tones) } finally { tones.close() }
        samples += planes.length / 2
        await room(heard)
        return take()
      },
      async finish() {
        await seen.flush().catch(err => { throw failed || err })
        if (!muted) await heard.flush().catch(() => { muted = true })
        const rest = take()
        close()
        return rest
      },
      close
    }
  }

  /** tracks: [{kind: "video", width, height, timescale, samples: [{data, dur, key, cts}], avcC: Uint8Array}
   *           {kind: "audio", rate, channels, samples: [{data, dur}], asc: Uint8Array, bitrate}]
   *  Returns Uint8Array: ftyp, moov (sample tables), mdat. Each sample is one chunk. */
  function mp4(tracks) {
    var ftyp = box("ftyp", str("isom"), u32(512), str("isom"), str("iso2"), str("avc1"), str("mp41"));
    var movieTs = 1000;
    function durOf(tr) { var d = 0; tr.samples.forEach(function (s) { d += s.dur; }); return d; }
    function moov(offsets) {
      var maxDur = 0, traks = tracks.map(function (tr, i) {
        var tsc = tr.kind === "video" ? tr.timescale : tr.rate, d = durOf(tr), mdur = Math.round(d * movieTs / tsc);
        if (mdur > maxDur) maxDur = mdur;
        var tkhd = full("tkhd", 0, 3, u32(0), u32(0), u32(i + 1), u32(0), u32(mdur), zeros(8), u16(0), u16(i),
          u16(tr.kind === "audio" ? 0x0100 : 0), u16(0), MATRIX,
          u32((tr.kind === "video" ? tr.width : 0) * 65536), u32((tr.kind === "video" ? tr.height : 0) * 65536));
        var mdhd = full("mdhd", 0, 0, u32(0), u32(0), u32(tsc), u32(d), u16(0x55c4), u16(0));
        var hdlr = full("hdlr", 0, 0, u32(0), str(tr.kind === "video" ? "vide" : "soun"), zeros(12), str(tr.kind === "video" ? "VideoHandler" : "SoundHandler"), [0]);
        var xmhd = tr.kind === "video" ? full("vmhd", 0, 1, u16(0), u16(0), u16(0), u16(0)) : full("smhd", 0, 0, u16(0), u16(0));
        var dinf = box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1)));
        var entry;
        if (tr.kind === "video") {
          entry = box("avc1", zeros(6), u16(1), u16(0), u16(0), zeros(12), u16(tr.width), u16(tr.height),
            u32(0x00480000), u32(0x00480000), u32(0), u16(1), zeros(32), u16(0x18), u16(0xffff), box("avcC", tr.avcC),
            box("colr", str("nclx"), u16(1), u16(1), u16(1), [0])); // BT.709 primaries, transfer and matrix, video range (yuv)
        } else {
          var asc = Array.prototype.slice.call(tr.asc);
          var dsi = [0x05, asc.length].concat(asc);
          var dcd = [0x04, 13 + dsi.length, 0x40, 0x15].concat(u24(0), u32(tr.bitrate || 128000), u32(tr.bitrate || 128000), dsi);
          var esd = [0x03, 3 + dcd.length + 3].concat(u16(1), [0], dcd, [0x06, 1, 0x02]);
          entry = box("mp4a", zeros(6), u16(1), zeros(8), u16(tr.channels), u16(16), u16(0), u16(0), u32(tr.rate * 65536), full("esds", 0, 0, esd));
        }
        var stsd = full("stsd", 0, 0, u32(1), entry);
        // stts: runs of equal durations.
        var runs = [];
        tr.samples.forEach(function (s) { var l = runs[runs.length - 1]; if (l && l[1] === s.dur) l[0]++; else runs.push([1, s.dur]); });
        var stts = full("stts", 0, 0, u32(runs.length), [].concat.apply([], runs.map(function (r) { return u32(r[0]).concat(u32(r[1])); })));
        var boxes = [stsd, stts];
        if (tr.kind === "video") {
          var keys = [];
          tr.samples.forEach(function (s, k) { if (s.key) keys.push(k + 1); });
          if (keys.length < tr.samples.length) boxes.push(full("stss", 0, 0, u32(keys.length), [].concat.apply([], keys.map(u32))));
          if (tr.samples.some(function (s) { return s.cts; })) {
            var cr = [];
            tr.samples.forEach(function (s) { var l = cr[cr.length - 1], v = s.cts || 0; if (l && l[1] === v) l[0]++; else cr.push([1, v]); });
            boxes.push(full("ctts", 1, 0, u32(cr.length), [].concat.apply([], cr.map(function (r) { return u32(r[0]).concat(u32(r[1] >>> 0)); }))));
          }
        }
        boxes.push(full("stsc", 0, 0, u32(1), u32(1), u32(1), u32(1)));
        var sizes = new Uint8Array(tr.samples.length * 4);
        tr.samples.forEach(function (s, k) { sizes.set(u32(s.data.length), k * 4); });
        boxes.push(full("stsz", 0, 0, u32(0), u32(tr.samples.length), sizes));
        var co = new Uint8Array(tr.samples.length * 4);
        offsets[i].forEach(function (off, k) { co.set(u32(off), k * 4); });
        boxes.push(full("stco", 0, 0, u32(tr.samples.length), co));
        var stbl = box.apply(null, ["stbl"].concat(boxes));
        return box("trak", tkhd, box("mdia", mdhd, hdlr, box("minf", xmhd, dinf, stbl)));
      });
      var mvhd = full("mvhd", 0, 0, u32(0), u32(0), u32(movieTs), u32(maxDur), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1));
      return box.apply(null, ["moov", mvhd].concat(traks));
    }
    // Lay the samples out in mdat: video first, then audio.
    var rel = tracks.map(function () { return []; }), pos = 0;
    tracks.forEach(function (tr, i) { tr.samples.forEach(function (s) { rel[i].push(pos); pos += s.data.length; }); });
    var probe = moov(rel), head = ftyp.length + probe.length + 8;
    var mv = moov(rel.map(function (l) { return l.map(function (x) { return x + head; }); }));
    var out = new Uint8Array(ftyp.length + mv.length + 8 + pos), o = 0;
    out.set(ftyp, o); o += ftyp.length;
    out.set(mv, o); o += mv.length;
    out.set(u32(8 + pos), o); out.set(str("mdat"), o + 4); o += 8;
    tracks.forEach(function (tr) { tr.samples.forEach(function (s) { out.set(s.data, o); o += s.data.length; }); });
    return out;
  }

  /** An AudioSpecificConfig for AAC-LC when the encoder gives none. */
  function asc(rate, channels) {
    var idx = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000].indexOf(rate);
    if (idx < 0) idx = 3;
    return new Uint8Array([(2 << 3) | (idx >> 1), ((idx & 1) << 7) | (channels << 3)]);
  }

  // ------------------------------------------------------------------ gif
  /** new Gif(w, h); addFrame(rgba Uint8ClampedArray, delayCs); finish() -> Uint8Array.
   *  One global palette (median cut over the frames given to setPalette), no dithering. */
  function Gif(w, h) {
    var chunks = [], palette = null, lookup = new Int16Array(32768).fill(-1);
    function bytes(a) { chunks.push(a instanceof Uint8Array ? a : new Uint8Array(a)); }
    function nearest(r, g, b) {
      var key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3), v = lookup[key];
      if (v >= 0) return v;
      var best = 0, bd = 1e9;
      for (var i = 0; i < palette.length; i++) {
        var p = palette[i], d = (p[0] - r) * (p[0] - r) * 2 + (p[1] - g) * (p[1] - g) * 3 + (p[2] - b) * (p[2] - b);
        if (d < bd) { bd = d; best = i; }
      }
      lookup[key] = best;
      return best;
    }
    function setPalette(samples) {
      var alike = new Map(); // by the colour's 15 bits, the sums of what was seen: [red, green, blue, how many]
      samples.forEach(function (px) {
        for (var i = 0; i < px.length; i += 8) {
          var key = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3), sum = alike.get(key);
          if (!sum) alike.set(key, sum = [0, 0, 0, 0]);
          sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; sum[3]++;
        }
      });
      // their real average, not the middle of the bits: a flat colour stays the colour it is
      var cols = Array.from(alike.values(), function (sum) { return [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], sum[3]]; });
      var boxes = [cols.slice()];
      while (boxes.length < 256) {
        var bi = -1, br = 0, bc = 0;
        boxes.forEach(function (bx, i) {
          if (bx.length < 2) return;
          for (var c = 0; c < 3; c++) {
            var mn = 255, mx = 0;
            bx.forEach(function (p) { if (p[c] < mn) mn = p[c]; if (p[c] > mx) mx = p[c]; });
            var score = (mx - mn) * Math.log(1 + bx.length);
            if (score > br) { br = score; bi = i; bc = c; }
          }
        });
        if (bi < 0) break;
        var bx = boxes[bi].sort(function (a, b) { return a[bc] - b[bc]; }), tot = 0, half = 0, cut = 1;
        bx.forEach(function (p) { tot += p[3]; });
        for (var k = 0; k < bx.length - 1; k++) { half += bx[k][3]; if (half >= tot / 2) { cut = k + 1; break; } }
        boxes.splice(bi, 1, bx.slice(0, cut), bx.slice(cut));
      }
      palette = boxes.filter(function (b) { return b.length; }).map(function (bx) {
        var r = 0, g = 0, b = 0, n = 0;
        bx.forEach(function (p) { r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; n += p[3]; });
        return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
      });
      while (palette.length < 256) palette.push([0, 0, 0]);
      cols.forEach(function (p) { nearest(Math.round(p[0]), Math.round(p[1]), Math.round(p[2])); }); // looked up by the average, not by the first pixel to come
      bytes(str("GIF89a").concat([w & 255, w >> 8, h & 255, h >> 8, 0xf7, 0, 0]));
      bytes([].concat.apply([], palette));
      bytes([0x21, 0xff, 0x0b].concat(str("NETSCAPE2.0"), [3, 1, 0, 0, 0]));
    }
    // LZW codes by (prefix code, next index), a flat table that only the entries set since the last clear are
    // wiped from; codes are 258..4095, so 0 is "none". out holds the code stream: at most one 12-bit code a pixel,
    // plus a clear code every 3838 codes.
    var dict = new Int16Array(4096 * 256), used = new Int32Array(4096), out = new Uint8Array(Math.ceil((w * h * 1.01 + 8) * 1.5)), idx = new Uint8Array(w * h);
    function lzw(idx) {
      var minCode = 8, clear = 256, eoi = 257, o = 0, cur = 0, nbits = 0, size = minCode + 1, next = 258, nUsed = 0;
      function emit(code) {
        cur |= code << nbits; nbits += size;
        while (nbits >= 8) { out[o++] = cur & 255; cur >>>= 8; nbits -= 8; }
      }
      function wipe() { while (nUsed > 0) dict[used[--nUsed]] = 0; }
      emit(clear);
      var prefix = idx[0];
      for (var i = 1; i < idx.length; i++) {
        var k = idx[i], key = prefix * 256 + k, v = dict[key];
        if (v !== 0) { prefix = v; continue; }
        emit(prefix);
        if (next < 4096) {
          dict[key] = next++; used[nUsed++] = key;
          if (next > (1 << size) && size < 12) size++;
        } else { emit(clear); wipe(); next = 258; size = minCode + 1; }
        prefix = k;
      }
      emit(prefix); emit(eoi);
      wipe();
      if (nbits > 0) out[o++] = cur & 255;
      var blocks = new Uint8Array(o + Math.ceil(o / 255) + 2), b = 0;
      blocks[b++] = minCode;
      for (var j = 0; j < o; j += 255) { var n = Math.min(255, o - j); blocks[b++] = n; blocks.set(out.subarray(j, j + n), b); b += n; }
      blocks[b++] = 0;
      return blocks;
    }
    return {
      setPalette: setPalette,
      addFrame: function (px, delayCs) {
        var n = w * h;
        for (var i = 0, p = 0; i < n; i++, p += 4) idx[i] = nearest(px[p], px[p + 1], px[p + 2]);
        bytes([0x21, 0xf9, 4, 0x04, delayCs & 255, delayCs >> 8, 0, 0]);
        bytes([0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0]);
        bytes(lzw(idx));
      },
      finish: function () {
        bytes([0x3b]);
        var len = 0; chunks.forEach(function (c) { len += c.length; });
        var out = new Uint8Array(len), o = 0;
        chunks.forEach(function (c) { out.set(c, o); o += c.length; });
        return out;
      }
    };
  }

  window.MotionEncode = { mp4: mp4, yuv: yuv, encoder: mp4Encoder, asc: asc, Gif: Gif };
})();
