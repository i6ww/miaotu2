const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  uv = vec2(p.x, 1. - p.y);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D media;
uniform vec2 size;
uniform float start;
uniform vec4 drops[20];
in vec2 uv;
out vec4 color;

// Compress distant waves and let small surface currents bend each crest.
vec2 surface(vec2 p) {
  float y = p.y / size.y;
  float current = sin(p.x * .048 + p.y * .105) + .5 * sin(p.x * .11 - p.y * .19);
  return vec2(p.x + 2.2 * sin(p.y * .23), p.y * (4.2 - 1.08 * y) + current * 1.75);
}

void main() {
  vec2 point = uv * size;
  vec2 water = surface(point);
  vec2 normal = vec2(0.);
  for (int i = 0; i < 20; ++i) {
    vec4 drop = drops[i];
    if (drop.w == 0.) break;
    float age = drop.z;
    float radius = age * (202. - 32. * age);
    if (abs(point.x - drop.x) > radius + 42.) continue;
    vec2 delta = water - surface(drop.xy);
    float d = length(delta);
    float phase = d - radius;
    if (phase > 40. || phase < -120.) continue;

    // A broad leading swell is followed by shorter, weaker ripples.
    float width = 14. + age * 5.;
    float front = phase / width;
    float tail = (phase + 24.) / (width * 2.3);
    float swell = front * exp(-front * front);
    float wake = sin(phase * (.15 - .00048 * phase)) * exp(-tail * tail);
    float falloff = smoothstep(0., 12., d) * drop.w;
    normal += delta / max(d, 1.) * (1.6 * swell + .46 * wake) * falloff;
  }

  normal /= 1. + .68 * length(normal);
  float fade = smoothstep(0., 16., point.y);
  vec2 offset = normal * vec2(2.8, 5.4) * fade;
  vec2 sampleUV = (point + offset) / size;
  sampleUV.y = mix(start, 1., sampleUV.y);
  vec3 pixel = texture(media, sampleUV).rgb;
  float light = dot(normal, vec2(-.22, .98));
  vec3 reflection = pixel * (1. + light * .24) + vec3(1., .87, .77) * max(light, 0.) * .12;
  float alpha = fade * smoothstep(.0, .12, length(normal));
  color = vec4(reflection * alpha, alpha);
}`;

type Source = HTMLImageElement | HTMLVideoElement;

function renderer(canvas: HTMLCanvasElement, start: number) {
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false });
  if (!gl) return;
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const size = gl.getUniformLocation(program, 'size');
  const drops = gl.getUniformLocation(program, 'drops[0]');
  gl.uniform1f(gl.getUniformLocation(program, 'start'), start);
  let lastFrame = -1;
  return {
    draw(source: Source, data: Float32Array) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const width = Math.min(w, 1600);
      const height = Math.ceil(h * width / w);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, canvas.height);
      }
      const time = source instanceof HTMLVideoElement ? source.currentTime : 0;
      if (time !== lastFrame) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        lastFrame = time;
      }
      gl.uniform2f(size, w, h);
      gl.uniform4fv(drops, data);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

// Coordinates are local to the cropped 16:9 plate, including its moving transform.
export function attachWater(canvas: HTMLCanvasElement, source: Source, start: number) {
  canvas.style.height = (1 - start) * 100 + '%';
  const waves: { x: number; y: number; time: number; power: number }[] = [];
  const data = new Float32Array(20 * 4);
  let previous: { x: number; y: number; time: number } | undefined;
  let view: ReturnType<typeof renderer>;
  let frame = 0;
  let lastDraw = 0;
  let disabled = false;

  function draw(now: number) {
    frame = 0;
    while (waves.length && now - waves[0].time >= 1850) waves.shift();
    if (!waves.length) {
      canvas.hidden = true;
      return;
    }
    if (now - lastDraw >= 15) {
      data.fill(0);
      waves.forEach(({ x, y, time, power }, i) => {
        const age = Math.max(0, now - time);
        data.set([x, y, age / 1000, power * (1 - age / 1850) ** 2], i * 4);
      });
      view?.draw(source, data);
      lastDraw = now;
    }
    frame = requestAnimationFrame(draw);
  }

  function ripple(event: PointerEvent) {
    const plate = canvas.parentElement;
    if (disabled || !plate || !event.isPrimary) return;
    if (event.target instanceof Element && event.target.closest('button, a, form, header, summary')) {
      previous = undefined;
      return;
    }
    if (source instanceof HTMLVideoElement ? source.readyState < 2 : !source.naturalWidth) return;
    const rect = plate.getBoundingClientRect();
    const x = (event.clientX - rect.left) * plate.clientWidth / rect.width;
    const y = ((event.clientY - rect.top) / rect.height - start) * plate.clientHeight;
    if (y <= 0 || y > plate.clientHeight * (1 - start)) {
      previous = undefined;
      return;
    }
    const now = performance.now();
    const press = event.type === 'pointerdown';
    const from = !press && previous && now - previous.time < 160 ? previous : undefined;
    const distance = from ? Math.hypot(x - from.x, (y - from.y) * 2.4) : 0;
    if (from && distance < 9) return;
    view ??= renderer(canvas, start);
    if (!view) {
      disabled = true;
      return;
    }

    // Resample the stroke by distance so fast passes leave a connected wake.
    const count = Math.max(1, Math.min(6, Math.round(distance / 16)));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const power = press ? 1.58 : from ? .32 : .46;
      waves.push({
        x: from ? from.x + (x - from.x) * t : x,
        y: from ? from.y + (y - from.y) * t : y,
        time: from ? from.time + (now - from.time) * t : now,
        power,
      });
    }
    previous = { x, y, time: now };
    if (waves.length > 20) waves.splice(0, waves.length - 20);
    canvas.hidden = false;
    if (!frame) draw(now);
  }

  window.addEventListener('pointermove', ripple);
  window.addEventListener('pointerdown', ripple);
  return () => {
    window.removeEventListener('pointermove', ripple);
    window.removeEventListener('pointerdown', ripple);
    cancelAnimationFrame(frame);
    canvas.hidden = true;
    view?.dispose();
  };
}
