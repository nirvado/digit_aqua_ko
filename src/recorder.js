// 캔버스 녹화(webm). 3단계 AI 영상 전에 무료 미리보기·물멍 영상 초안으로 써요.
export class CanvasRecorder {
  constructor(canvas) { this.canvas = canvas; this.rec = null; }

  get active() { return !!this.rec; }

  start(fps = 30) {
    const stream = this.canvas.captureStream(fps);
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    this.chunks = [];
    this.rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(1000);
  }

  stop(filename = 'aquarium.webm') {
    return new Promise((resolve) => {
      if (!this.rec) return resolve();
      this.rec.onstop = () => {
        const blob = new Blob(this.chunks, { type: 'video/webm' });
        download(blob, filename);
        this.rec = null;
        resolve(blob);
      };
      this.rec.stop();
    });
  }
}

export function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
