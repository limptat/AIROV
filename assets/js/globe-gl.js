/* ──────────────────────────────────────────────────────────────────────────
   Photo globe (prototype, WebGL2)

   Paints NASA imagery onto the same orthographic projection D3 uses in
   viewer.js, so the vehicle badges drawn on the 2D canvas above line up.
     Dark mode   Earth at night: city lights, terrain relief, moonlit clouds
     Light mode  Blue Marble: daytime Earth with clouds and a sun glint
   Both get an atmosphere in the brand blues.

   render() returns false until the current mode's images have loaded, or if
   WebGL2 isn't available; viewer.js then draws its vector globe instead.
   Phones and tablets can take the graphics context away while the page is in the
   background: the vector globe stands in until it is back and set up again.

   Images live in assets/vendor/globe/*.js as data URLs, so WebGL can use them
   when the prototype is opened from disk (file://), like land-50m.js.
   `clouds: false` draws the globe without clouds (Fleet's Live clouds layer).
   Angular: a GlobeRenderer used by <app-fleet-globe>; load the JPEGs as normal assets.
   ────────────────────────────────────────────────────────────────────────── */
(() => {
  const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uColor, uWater, uRelief, uClouds;
uniform vec2 uCenter;   // globe centre, device px (GL y-up)
uniform float uRadius;  // device px
uniform vec2 uRot;      // d3 rotate [lambda, phi] in radians
uniform float uDay;     // 0 = night (dark mode), 1 = day (light mode)
uniform float uCloudy;  // 0 = clear sky, 1 = clouds (the Live clouds layer)
out vec4 outColor;

const float PI = 3.141592653589793;
const vec3 LIGHT = vec3(-0.5016, 0.5472, 0.6702); // upper left, toward the viewer (normalised)

void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uRadius;
  float d = length(p);
  vec3 air = mix(vec3(0.02, 0.45, 1.0), vec3(0.45, 0.72, 1.0), uDay);

  // Atmosphere glow beyond the edge, a little stronger on the lit side
  float side = 0.78 + 0.22 * dot(p / max(d, 1e-4), normalize(LIGHT.xy));
  float g = exp(-max(d - 1.0, 0.0) * 13.0) * mix(0.6, 0.55, uDay) * side;
  vec4 glow = vec4(air * g, g);
  if (d > 1.0 + 1.5 / uRadius) { outColor = glow; return; }

  float z = sqrt(max(1.0 - d * d, 0.0));
  vec3 n = vec3(p, z);

  // Screen point -> longitude/latitude (inverse of d3.geoOrthographic().rotate([lambda, phi, 0]))
  float lr = atan(p.x, z), pr = asin(clamp(p.y, -1.0, 1.0));
  vec3 c = vec3(cos(lr) * cos(pr), sin(lr) * cos(pr), sin(pr));
  float lam = atan(c.y, c.x * cos(uRot.y) + c.z * sin(uRot.y)) - uRot.x;
  float phi = asin(clamp(c.z * cos(uRot.y) - c.x * sin(uRot.y), -1.0, 1.0));

  vec2 uv = vec2(fract(lam / (2.0 * PI) + 0.5), 0.5 - phi / PI);
  // Use whichever derivatives don't jump at the 180th meridian, so mipmapping leaves no seam
  vec2 uv2 = vec2(fract(uv.x + 0.5) - 0.5, uv.y);
  vec2 dx = dFdx(uv), dy = dFdy(uv), dx2 = dFdx(uv2), dy2 = dFdy(uv2);
  if (abs(dx2.x) + abs(dy2.x) < abs(dx.x) + abs(dy.x)) { dx = dx2; dy = dy2; }

  vec3 base = textureGrad(uColor, uv, dx, dy).rgb;
  float water = textureGrad(uWater, uv, dx, dy).r;
  float cloud = textureGrad(uClouds, uv, dx, dy).r * uCloudy;

  // Terrain relief from the height map, lit from the north-west
  vec2 e = vec2(1.5 / 2048.0, 1.5 / 1024.0);
  float hW = textureGrad(uRelief, uv - vec2(e.x, 0.0), dx, dy).r, hE = textureGrad(uRelief, uv + vec2(e.x, 0.0), dx, dy).r;
  float hN = textureGrad(uRelief, uv - vec2(0.0, e.y), dx, dy).r, hS = textureGrad(uRelief, uv + vec2(0.0, e.y), dx, dy).r;
  float relief = clamp(((hE - hW) + (hS - hN)) * mix(2.0, 3.0, uDay), -0.3, 0.3) * (1.0 - water);

  float diffuse = max(dot(n, LIGHT), 0.0);
  float glint = pow(max(dot(reflect(-LIGHT, n), vec3(0.0, 0.0, 1.0)), 0.0), 32.0);
  vec3 col;

  if (uDay < 0.5) {
    // Night: blue-grey land, deep navy sea, warm city lights with a soft glow
    float lights = clamp((base.r - base.b) * 4.0, 0.0, 1.0);
    vec3 soft = textureGrad(uColor, uv, dx * 6.0, dy * 6.0).rgb;   // blurred copy, for the glow
    float halo = clamp((soft.r - soft.b) * 5.0, 0.0, 1.0);
    vec3 land = base * vec3(1.0, 1.08, 1.22) * 1.45;
    vec3 sea = vec3(0.008, 0.028, 0.08) + base * 0.4;
    col = mix(land, sea, water) * (1.0 + relief);
    col = mix(col, vec3(0.16, 0.22, 0.34), cloud * 0.18);
    col *= 0.6 + 0.5 * diffuse;
    col += vec3(1.0, 0.74, 0.40) * pow(lights, 1.3) * (1.0 - cloud * 0.5) * 2.2;
    col += vec3(1.0, 0.62, 0.28) * halo * 0.35;
    col += vec3(0.3, 0.55, 1.0) * glint * water * 0.15;
  } else {
    // Day: Blue Marble with clouds and a sun glint on the sea
    col = base * 1.08 * (1.0 + relief * 0.7);
    col = mix(col, vec3(1.0), cloud * 0.7);
    col *= 0.42 + 0.72 * diffuse;
    col += vec3(1.0, 0.97, 0.92) * glint * water * (1.0 - cloud) * 0.4;
  }

  // Atmosphere seen edge-on
  col = mix(col, air * mix(0.7, 1.0, uDay), pow(1.0 - z, 3.0) * mix(0.75, 0.75, uDay));
  col += air * pow(1.0 - z, 10.0) * 0.35;

  float edge = clamp((1.0 - d) * uRadius + 0.5, 0.0, 1.0); // soft 1px edge
  outColor = mix(glow, vec4(col, 1.0), edge);
}`;

  const SETS = { dark: ['night', 'water', 'relief', 'clouds'], light: ['day', 'water', 'relief', 'clouds'] };

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function createGlobeGL(canvas) {
    const gl = canvas && canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;

    const shader = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    let U, textures, pending, lost = false;
    function setUp() {
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(program, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      U = Object.fromEntries(['uColor', 'uWater', 'uRelief', 'uClouds', 'uCenter', 'uRadius', 'uRot', 'uDay', 'uCloudy']
        .map((name) => [name, gl.getUniformLocation(program, name)]));
      textures = {}; // name -> WebGLTexture once loaded
      pending = {};
      lost = false;
    }
    try { setUp(); } catch (err) { console.warn('Photo globe unavailable:', err); return null; }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { try { setUp(); } catch (err) { console.warn('Photo globe unavailable:', err); } });

    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');

    function load(name) {
      if (textures[name] || pending[name]) return;
      const into = textures; // a new context starts a new set: images for the old one are dropped
      pending[name] = (async () => {
        if (!window.AIROV_GLOBE?.[name]) await loadScript(`assets/vendor/globe/earth-${name}.js`);
        const img = new Image();
        img.src = window.AIROV_GLOBE[name];
        await img.decode();
        if (into !== textures || lost) return;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        into[name] = tex;
        delete window.AIROV_GLOBE[name]; // the GPU has it now
      })().catch((err) => console.warn(`Globe image "${name}" failed to load`, err));
    }

    function ready(mode) {
      const set = SETS[mode];
      set.forEach(load);
      return set.every((name) => textures[name]);
    }

    // Draw the globe; false while this mode's images are still loading
    function render({ mode, cx, cy, r, rotation, clouds = true }) {
      if (lost || !ready(mode)) { canvas.style.opacity = '0'; return false; }
      const { width: w, height: h } = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const [color, ...rest] = SETS[mode];
      [color, ...rest].forEach((name, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, textures[name]); });
      gl.uniform1i(U.uColor, 0); gl.uniform1i(U.uWater, 1); gl.uniform1i(U.uRelief, 2); gl.uniform1i(U.uClouds, 3);
      gl.uniform2f(U.uCenter, cx, H - cy);
      gl.uniform1f(U.uRadius, r);
      gl.uniform2f(U.uRot, rotation[0] * Math.PI / 180, rotation[1] * Math.PI / 180);
      gl.uniform1f(U.uDay, mode === 'light' ? 1 : 0);
      gl.uniform1f(U.uCloudy, clouds ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.style.opacity = '1';
      return true;
    }

    return { render };
  }

  // How cloudy it is, 0 … 1, on a cols × rows grid from the same cloud image: the plain map draws its clouds from it
  async function loadCloudGrid(cols, rows) {
    if (!window.AIROV_GLOBE?.clouds) await loadScript('assets/vendor/globe/earth-clouds.js');
    const img = new Image();
    img.src = window.AIROV_GLOBE.clouds;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: cols, height: rows });
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, cols, rows);
    const px = g.getImageData(0, 0, cols, rows).data;
    return Float64Array.from({ length: cols * rows }, (_, i) => px[i * 4] / 255);
  }

  window.AIROV = { ...(window.AIROV || {}), createGlobeGL, loadCloudGrid };
})();
