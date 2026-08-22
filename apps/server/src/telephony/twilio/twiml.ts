// ============================================================
// audioUtils.ts — mulaw / base64 / TwiML helpers
// No external dependencies — pure Buffer manipulation.
// ============================================================

// Standard mulaw decode table (256 entries)
// Reference: ITU-T G.711 µ-law to linear PCM conversion
const MULAW_DECODE_TABLE: readonly number[] = [
  -32124, -31100, -30076, -29052, -28028, -27004, -25980, -24956, -23932,
  -22908, -21884, -20860, -19836, -18812, -17788, -16764, -15996, -15484,
  -14972, -14460, -13948, -13436, -12924, -12412, -11900, -11388, -10876,
  -10364, -9852, -9340, -8828, -8316, -7932, -7676, -7420, -7164, -6908,
  -6652, -6396, -6140, -5884, -5628, -5372, -5116, -4860, -4604, -4348,
  -4092, -3900, -3772, -3644, -3516, -3388, -3260, -3132, -3004, -2876,
  -2748, -2620, -2492, -2364, -2236, -2108, -1980, -1884, -1820, -1756,
  -1692, -1628, -1564, -1500, -1436, -1372, -1308, -1244, -1180, -1116,
  -1052, -988, -924, -876, -844, -812, -780, -748, -716, -684, -652, -620,
  -588, -556, -524, -492, -460, -428, -396, -372, -356, -340, -324, -308,
  -292, -276, -260, -244, -228, -212, -196, -180, -164, -148, -132, -120,
  -112, -104, -96, -88, -80, -72, -64, -56, -48, -40, -32, -24, -16, -8, 0,
  32124, 31100, 30076, 29052, 28028, 27004, 25980, 24956, 23932, 22908,
  21884, 20860, 19836, 18812, 17788, 16764, 15996, 15484, 14972, 14460,
  13948, 13436, 12924, 12412, 11900, 11388, 10876, 10364, 9852, 9340, 8828,
  8316, 7932, 7676, 7420, 7164, 6908, 6652, 6396, 6140, 5884, 5628, 5372,
  5116, 4860, 4604, 4348, 4092, 3900, 3772, 3644, 3516, 3388, 3260, 3132,
  3004, 2876, 2748, 2620, 2492, 2364, 2236, 2108, 1980, 1884, 1820, 1756,
  1692, 1628, 1564, 1500, 1436, 1372, 1308, 1244, 1180, 1116, 1052, 988,
  924, 876, 844, 812, 780, 748, 716, 684, 652, 620, 588, 556, 524, 492, 460,
  428, 396, 372, 356, 340, 324, 308, 292, 276, 260, 244, 228, 212, 196, 180,
  164, 148, 132, 120, 112, 104, 96, 88, 80, 72, 64, 56, 48, 40, 32, 24, 16,
  8, 0,
];

/**
 * Decode a base64 string to a raw Buffer.
 * Used to convert Twilio's base64-encoded mulaw audio payload
 * into a binary Buffer before sending to Deepgram.
 */
export function base64ToBuffer(base64: string): Buffer {
  return Buffer.from(base64, "base64");
}

/**
 * Convert a mulaw-encoded audio Buffer to linear16 PCM.
 * Output: Buffer of 16-bit signed integers, little-endian.
 * Used when you need PCM for further processing.
 */
export function mulawToLinear16(mulawBuffer: Buffer): Buffer {
  const pcm = Buffer.allocUnsafe(mulawBuffer.length * 2);
  for (let i = 0; i < mulawBuffer.length; i++) {
    const sample = MULAW_DECODE_TABLE[mulawBuffer[i] ?? 0] ?? 0;
    pcm.writeInt16LE(sample, i * 2);
  }
  return pcm;
}

/**
 * Convert a linear16 PCM audio Buffer to mulaw-encoded Buffer.
 * Output: Buffer of 8-bit mulaw encoded integers.
 * Used for transcoding audio back to Twilio's expected format.
 */
export function linear16ToMulaw(pcmBuffer: Buffer): Buffer {
  const BIAS = 0x84;
  const CLIP = 32635;
  const mulaw = Buffer.allocUnsafe(pcmBuffer.length / 2);
  
  for (let i = 0; i < pcmBuffer.length; i += 2) {
    let sample = pcmBuffer.readInt16LE(i);
    
    // clip to avoid overflow
    if (sample > CLIP) sample = CLIP;
    else if (sample < -CLIP) sample = -CLIP;
    
    const sign = (sample >> 8) & 0x80;
    if (sign !== 0) sample = -sample;
    
    sample += BIAS;
    
    let exponent = 7;
    for (let expMask = 0x4000; (sample & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {}
    
    const mantissa = (sample >> (exponent + 3)) & 0x0F;
    const ulawByte = ~(sign | (exponent << 4) | mantissa);
    
    mulaw[i / 2] = ulawByte;
  }
  return mulaw;
}

/**
 * Create a standard 44-byte WAV header for raw PCM audio.
 */
export function createWavHeader(dataLength: number, sampleRate: number): Buffer {
  const buffer = Buffer.alloc(44);
  // RIFF chunk descriptor
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataLength, 4); // ChunkSize
  buffer.write("WAVE", 8);
  // fmt sub-chunk
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  buffer.writeUInt16LE(1, 20);  // AudioFormat (1 for PCM)
  buffer.writeUInt16LE(1, 22);  // NumChannels (1 channel)
  buffer.writeUInt32LE(sampleRate, 24); // SampleRate
  buffer.writeUInt32LE(sampleRate * 2, 28); // ByteRate (SampleRate * NumChannels * BitsPerSample/8)
  buffer.writeUInt16LE(2, 32);  // BlockAlign
  buffer.writeUInt16LE(16, 34); // BitsPerSample
  // data sub-chunk
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataLength, 40); // Subchunk2Size
  
  return buffer;
}

/**
 * Build a TwiML XML response that:
 *  1. Says a greeting to the caller
 *  2. Opens a Media Stream WebSocket to websocketUrl
 * Twilio will execute this XML when the call is answered.
 */
export function buildTwiMLResponse(websocketUrl: string, businessId?: string): string {
  // Extract businessId from URL query string as fallback
  const urlBusinessId = businessId ?? new URL(websocketUrl.replace(/^wss?:\/\//, "https://")).searchParams.get("businessId") ?? "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="alice">Hello! You have reached Aria, your AI receptionist. How can I help you today?</Say>
  <Connect>
    <Stream url="${websocketUrl}">
      <Parameter name="businessId" value="${urlBusinessId}" />
    </Stream>
  </Connect>
</Response>`;
}

/**
 * Base64-encode an audio Buffer for sending back to Twilio via WebSocket.
 * Twilio expects base64-encoded mulaw audio in its media messages.
 */
export function encodeAudioForTwilio(audioBuffer: Buffer): string {
  return audioBuffer.toString("base64");
}
