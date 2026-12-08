/*!
 * Gargantua - agujero negro con lente gravitacional (estilo Interstellar)
 * -----------------------------------------------------------------------
 * Traza geodesicas nulas reales en la metrica de Schwarzschild:
 *
 *      d2u/dphi2 = -u + (3/2) * rs * u^2      con u = 1/r
 *
 * Eso es lo que produce el look de la pelicula: el disco de acrecion se ve
 * curvado por encima y por debajo del horizonte porque la luz de la cara
 * oculta rodea el agujero antes de llegar a la camara.
 *
 * Sin dependencias. WebGL2.
 *
 *      <script src="gargantua.js"></script>
 *      <script>Gargantua.create(document.querySelector('#hero'));</script>
 *
 * MIT
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Gargantua = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /*  Vertex shader: un solo triangulo que cubre la pantalla             */
  /* ------------------------------------------------------------------ */

  var VERT = [
    'out vec2 vUv;',
    'void main(){',
    '  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));',
    '  vUv = p;',
    '  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  /* ------------------------------------------------------------------ */
  /*  Escena: geodesicas + disco de acrecion + campo estelar lensado     */
  /* ------------------------------------------------------------------ */

  var FRAG_SCENE = [
    'precision highp float;',
    '',
    'out vec4 outColor;',
    '',
    'uniform vec2  uRes;',
    'uniform float uTime;',
    'uniform vec3  uCamPos;',
    'uniform mat3  uCamBasis;      // columnas: right, up, forward',
    'uniform float uTanHalfFov;',
    'uniform int   uSteps;',
    'uniform float uDiskIn;',
    'uniform float uDiskOut;',
    'uniform float uDiskThick;',
    'uniform float uSpin;',
    'uniform float uDoppler;',
    'uniform float uDiskGain;',
    'uniform float uStarGain;',
    'uniform float uEscape;',
    'uniform vec2  uShift;         // corre el centro: x en fraccion del ancho, y del alto',
    '',
    'const float RS = 1.0;         // radio de Schwarzschild = unidad de longitud',
    '',
    '/* ---------------------------- ruido ---------------------------- */',
    '',
    'float hash13(vec3 p3){',
    '  p3 = fract(p3 * 0.1031);',
    '  p3 += dot(p3, p3.zyx + 31.32);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    '',
    'vec3 hash33(vec3 p3){',
    '  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));',
    '  p3 += dot(p3, p3.yxz + 33.33);',
    '  return fract((p3.xxy + p3.yxx) * p3.zyx);',
    '}',
    '',
    'float vnoise(vec3 x){',
    '  vec3 i = floor(x);',
    '  vec3 f = fract(x);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash13(i + vec3(0.0, 0.0, 0.0));',
    '  float b = hash13(i + vec3(1.0, 0.0, 0.0));',
    '  float c = hash13(i + vec3(0.0, 1.0, 0.0));',
    '  float d = hash13(i + vec3(1.0, 1.0, 0.0));',
    '  float e = hash13(i + vec3(0.0, 0.0, 1.0));',
    '  float g = hash13(i + vec3(1.0, 0.0, 1.0));',
    '  float h = hash13(i + vec3(0.0, 1.0, 1.0));',
    '  float k = hash13(i + vec3(1.0, 1.0, 1.0));',
    '  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y),',
    '             mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);',
    '}',
    '',
    'float fbm(vec3 p){',
    '  float s = 0.0, a = 0.5;',
    '  for (int i = 0; i < 5; i++){',
    '    s += a * vnoise(p);',
    '    p = p * 2.03 + 7.31;',
    '    a *= 0.5;',
    '  }',
    '  return s;',
    '}',
    '',
    '/* ------------------------- campo estelar ------------------------- */',
    '',
    '// Una capa de estrellas. thr filtra celdas vacias: sin ese filtro cada',
    '// celda tendria estrella y el cielo se ve como ruido de television.',
    '// rad crece con scale para que el tamano angular quede constante.',
    'vec3 starLayer(vec3 d, float scale, float thr, float gain, float rad, float halo, float seed){',
    '  vec3 p  = d * scale;',
    '  vec3 id = floor(p);',
    '  vec3 f  = p - id;',
    '  vec3 rnd = hash33(id + seed);',
    '  if (rnd.x < thr) return vec3(0.0);',
    '  vec3 sp = 0.30 + 0.40 * hash33(id + seed + 7.7);   // siempre dentro de la celda',
    '  float dist = length(f - sp);',
    '  float mag  = pow(rnd.y, 5.0);',
    '  float s = smoothstep(rad, 0.0, dist) + smoothstep(rad * 2.6, 0.0, dist) * halo;',
    '  vec3 tint = mix(vec3(0.72, 0.82, 1.00), vec3(1.00, 0.85, 0.64), rnd.z);',
    '  return s * tint * (0.05 + 7.0 * mag) * gain;',
    '}',
    '',
    'vec3 starField(vec3 d){',
    '  return starLayer(d, 34.0, 0.800, 1.00, 0.060, 0.35,  3.1)',
    '       + starLayer(d, 58.0, 0.900, 0.55, 0.100, 0.15, 19.7)',
    '       + starLayer(d, 96.0, 0.965, 0.30, 0.165, 0.00, 41.3);',
    '}',
    '',
    'vec3 nebula(vec3 d){',
    '  float band = pow(clamp(1.0 - abs(dot(d, normalize(vec3(0.25, 0.86, -0.44)))), 0.0, 1.0), 3.5);',
    '  float n  = fbm(d * 3.5 + 21.0);',
    '  float n2 = fbm(d * 8.0 -  4.0);',
    '  float m  = band * smoothstep(0.34, 0.95, n) * (0.45 + 0.55 * n2);',
    '  vec3 cold = vec3(0.09, 0.14, 0.30);',
    '  vec3 warm = vec3(0.30, 0.19, 0.15);',
    '  return mix(cold, warm, smoothstep(0.40, 0.80, n2)) * m * 0.35;',
    '}',
    '',
    'vec3 background(vec3 d){',
    '  return (starField(d) + nebula(d)) * uStarGain;',
    '}',
    '',
    '/* ------------------------ disco de acrecion ------------------------ */',
    '/*  En la pelicula se elimino a proposito el corrimiento Doppler para  */',
    '/*  que el disco se viera simetrico. uDoppler = 0.0 replica ese look.  */',
    '',
    'vec4 sampleDisk(vec3 p, float r, float grazing, vec3 rd){',
    '  float rn  = clamp((r - uDiskIn) / (uDiskOut - uDiskIn), 0.0, 1.0);',
    '  float ang = atan(p.z, p.x);',
    '',
    '  // rotacion kepleriana: omega ~ r^-3/2',
    '  float omega = uSpin * pow(r, -1.5);',
    '  float phase = ang - omega * uTime;',
    '',
    '  // coordenada angular periodica -> el ruido no tiene costura',
    '  float az = 3.2;',
    '  vec3 np = vec3(cos(phase) * az, sin(phase) * az, log(r) * 3.0);',
    '',
    '  float n1   = fbm(np);',
    '  float n2   = fbm(np * 2.7 + 17.0);',
    '  float fine = fbm(vec3(np.xy * 2.2, np.z * 5.5) + 5.0);',
    '',
    '  float inner   = smoothstep(0.0, 0.06, rn);',
    '  float outer   = 1.0 - smoothstep(0.45, 1.0, rn);',
    '  float falloff = 1.0 / (0.55 + 2.2 * rn);',
    '  float dens = inner * outer * falloff;',
    '',
    '  dens *= mix(0.68, 1.32, n1);',
    '  dens *= mix(0.80, 1.20, n2);',
    '  dens *= mix(0.86, 1.14, fine);',
    '',
    '  // temperatura: blanco caliente adentro -> ambar afuera',
    '  vec3 c = mix(vec3(1.00, 0.93, 0.80), vec3(1.00, 0.66, 0.30), smoothstep(0.0, 0.30, rn));',
    '  c = mix(c, vec3(0.95, 0.42, 0.15), smoothstep(0.30, 1.0, rn));',
    '  c = mix(c, vec3(1.00, 0.98, 0.94), (1.0 - smoothstep(0.0, 0.14, rn)) * 0.7);',
    '',
    '  // camino optico por un disco fino: vista rasante = mas brillo',
    '  float path = uDiskThick / sqrt(grazing * grazing + 0.0025);',
    '  path = clamp(path, 0.35, 3.2);',
    '',
    '  float dop = 1.0;',
    '  if (uDoppler > 0.0){',
    '    vec3  vd   = normalize(vec3(-p.z, 0.0, p.x));',
    '    float beta = sqrt(0.5 * RS / r);',
    '    float g    = 1.0 / max(1.0 - beta * dot(vd, -rd), 0.2);',
    '    dop = mix(1.0, clamp(g * g * g, 0.15, 4.0), uDoppler);',
    '  }',
    '',
    '  float emis  = dens * path * dop * uDiskGain;',
    '  float alpha = clamp(dens * path * 0.55, 0.0, 0.97);',
    '  return vec4(c * emis, alpha);',
    '}',
    '',
    '/* --------------------- integracion de la geodesica --------------------- */',
    '',
    'float stepSize(float u){',
    '  return clamp(0.6 * u, 0.04, 0.14);',
    '}',
    '',
    'void rk4(inout float u, inout float du, float h){',
    '  float a1 = du;',
    '  float b1 = -u + 1.5 * RS * u * u;',
    '',
    '  float u2 = u + 0.5 * h * a1;',
    '  float a2 = du + 0.5 * h * b1;',
    '  float b2 = -u2 + 1.5 * RS * u2 * u2;',
    '',
    '  float u3 = u + 0.5 * h * a2;',
    '  float a3 = du + 0.5 * h * b2;',
    '  float b3 = -u3 + 1.5 * RS * u3 * u3;',
    '',
    '  float u4 = u + h * a3;',
    '  float a4 = du + h * b3;',
    '  float b4 = -u4 + 1.5 * RS * u4 * u4;',
    '',
    '  u  += (h / 6.0) * (a1 + 2.0 * a2 + 2.0 * a3 + a4);',
    '  du += (h / 6.0) * (b1 + 2.0 * b2 + 2.0 * b3 + b4);',
    '}',
    '',
    'vec3 trace(vec3 ro, vec3 rd){',
    '  float r0 = length(ro);',
    '  vec3  e1 = ro / r0;',
    '',
    '  // el foton se mueve en el plano generado por (posicion, direccion)',
    '  vec3  ep  = rd - dot(rd, e1) * e1;',
    '  float epl = length(ep);',
    '  vec3  e2  = (epl > 1.0e-5)',
    '            ? ep / epl',
    '            : normalize(cross(e1, abs(e1.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));',
    '  epl = max(epl, 1.0e-3);',
    '',
    '  float u  = 1.0 / r0;',
    '  float du = -u * dot(rd, e1) / epl;',
    '',
    '  float phi   = 0.0;',
    '  float prevU = u;',
    '  vec3  prevP = ro;',
    '  float prevY = ro.y;',
    '',
    '  vec3  col   = vec3(0.0);',
    '  float trans = 1.0;',
    '  bool  captured = false;',
    '  float r = r0;',
    '',
    '  for (int i = 0; i < 512; i++){',
    '    if (i >= uSteps) break;',
    '',
    '    float h = stepSize(u);',
    '    rk4(u, du, h);',
    '    phi += h;',
    '',
    '    if (u > 1.0 / (1.02 * RS)) { captured = true; break; }',
    '    u = max(u, 1.0e-6);',
    '    r = 1.0 / u;',
    '',
    '    vec3 pos = r * (cos(phi) * e1 + sin(phi) * e2);',
    '',
    '    // cruce del plano ecuatorial -> impacto con el disco',
    '    if (prevY * pos.y < 0.0 && trans > 0.004){',
    '      float t  = prevY / (prevY - pos.y);',
    '      float uc = mix(prevU, u, t);',
    '      float rc = 1.0 / max(uc, 1.0e-6);',
    '      if (rc > uDiskIn && rc < uDiskOut){',
    '        vec3 pc = mix(prevP, pos, t);',
    '        pc.y = 0.0;',
    '        pc.xz *= rc / max(length(pc.xz), 1.0e-5);',
    '',
    '        float ds      = max(length(pos - prevP), 1.0e-4);',
    '        float grazing = abs(pos.y - prevY) / ds;',
    '        vec3  vdir    = (pos - prevP) / ds;',
    '',
    '        vec4 dsk = sampleDisk(pc, rc, grazing, vdir);',
    '        col   += trans * dsk.rgb;',
    '        trans *= 1.0 - dsk.a;',
    '      }',
    '    }',
    '',
    '    prevP = pos; prevY = pos.y; prevU = u;',
    '    if (r > uEscape) break;',
    '  }',
    '',
    '  if (r < 5.0 * RS) captured = true;',
    '',
    '  if (!captured && trans > 0.004){',
    '    float rp = -du / (u * u);                  // dr/dphi',
    '    vec3 dirOut = normalize(rp * (cos(phi) * e1 + sin(phi) * e2)',
    '                          + r  * (-sin(phi) * e1 + cos(phi) * e2));',
    '    col += trans * background(dirOut);',
    '  }',
    '  return col;',
    '}',
    '',
    'void main(){',
    '  vec2 uv = (gl_FragCoord.xy - (0.5 + uShift) * uRes) / uRes.y * 2.0;',
    '  vec3 dir = normalize(uCamBasis[0] * uv.x * uTanHalfFov',
    '                     + uCamBasis[1] * uv.y * uTanHalfFov',
    '                     + uCamBasis[2]);',
    '  vec3 col = trace(uCamPos, dir);',
    '#ifdef ENCODE8',
    '  col = col / (1.0 + col);                     // Reinhard para caber en 8 bits',
    '#endif',
    '  outColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  /* ------------------------------------------------------------------ */
  /*  Post-proceso: extraccion de brillos, blur separable, composicion   */
  /* ------------------------------------------------------------------ */

  var DECODE = [
    'vec3 fetch(sampler2D t, vec2 uv){',
    '  vec3 c = texture(t, uv).rgb;',
    '#ifdef ENCODE8',
    '  c = c / max(1.0 - c, 1.0e-3);',
    '#endif',
    '  return c;',
    '}'
  ].join('\n');

  var FRAG_BRIGHT = [
    'precision highp float;',
    'in vec2 vUv;',
    'out vec4 outColor;',
    'uniform sampler2D uTex;',
    'uniform float uThreshold;',
    'uniform float uKnee;',
    DECODE,
    'void main(){',
    '  vec3 c = fetch(uTex, vUv);',
    '  float br = max(c.r, max(c.g, c.b));',
    '  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);',
    '  soft = soft * soft / (4.0 * uKnee + 1.0e-4);',
    '  float w = max(soft, br - uThreshold) / max(br, 1.0e-4);',
    '  outColor = vec4(c * w, 1.0);',
    '}'
  ].join('\n');

  var FRAG_DOWN = [
    'precision highp float;',
    'in vec2 vUv;',
    'out vec4 outColor;',
    'uniform sampler2D uTex;',
    'uniform vec2 uTexel;',
    'void main(){',
    '  vec3 s = texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb',
    '         + texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb',
    '         + texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb',
    '         + texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb;',
    '  outColor = vec4(s * 0.25, 1.0);',
    '}'
  ].join('\n');

  // gaussiano de 9 taps aprovechando el filtrado bilineal (5 fetches)
  var FRAG_BLUR = [
    'precision highp float;',
    'in vec2 vUv;',
    'out vec4 outColor;',
    'uniform sampler2D uTex;',
    'uniform vec2 uDir;',
    'void main(){',
    '  vec3 c = texture(uTex, vUv).rgb * 0.2270270270;',
    '  c += texture(uTex, vUv + uDir * 1.3846153846).rgb * 0.3162162162;',
    '  c += texture(uTex, vUv - uDir * 1.3846153846).rgb * 0.3162162162;',
    '  c += texture(uTex, vUv + uDir * 3.2307692308).rgb * 0.0702702703;',
    '  c += texture(uTex, vUv - uDir * 3.2307692308).rgb * 0.0702702703;',
    '  outColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  var FRAG_COMPOSITE = [
    'precision highp float;',
    'in vec2 vUv;',
    'out vec4 outColor;',
    'uniform sampler2D uScene;',
    'uniform sampler2D uBloom0;',
    'uniform sampler2D uBloom1;',
    'uniform sampler2D uBloom2;',
    'uniform float uExposure;',
    'uniform float uBloom;',
    'uniform float uAberration;',
    'uniform float uVignette;',
    'uniform float uGrain;',
    'uniform float uTime;',
    DECODE,
    '',
    'vec3 aces(vec3 x){',
    '  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;',
    '  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);',
    '}',
    '',
    'float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    '',
    'void main(){',
    '  vec2 uv = vUv;',
    '  vec2 d  = uv - 0.5;',
    '  float r2 = dot(d, d);',
    '',
    '  // aberracion cromatica radial, muy leve',
    '  float ab = uAberration * r2;',
    '  vec3 base;',
    '  base.r = fetch(uScene, uv - d * ab).r;',
    '  base.g = fetch(uScene, uv).g;',
    '  base.b = fetch(uScene, uv + d * ab).b;',
    '',
    '  vec3 bloom = texture(uBloom0, uv).rgb * 0.50',
    '             + texture(uBloom1, uv).rgb * 0.32',
    '             + texture(uBloom2, uv).rgb * 0.18;',
    '',
    '  vec3 col = base + bloom * uBloom;',
    '  col *= uExposure;',
    '  col = aces(col);',
    '',
    '  col *= mix(1.0, smoothstep(0.85, 0.15, r2), uVignette);',
    '  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col += (rnd(uv * 1024.0 + fract(uTime) * 91.7) - 0.5) * uGrain * (0.25 + 0.75 * luma);',
    '',
    '  outColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);',
    '}'
  ].join('\n');

  /* ------------------------------------------------------------------ */
  /*  Helpers WebGL                                                      */
  /* ------------------------------------------------------------------ */

  function compile(gl, type, src, defines) {
    var header = '#version 300 es\n' + (defines || '');
    var sh = gl.createShader(type);
    gl.shaderSource(sh, header + src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Gargantua: error compilando shader\n' + log);
    }
    return sh;
  }

  function program(gl, fragSrc, defines) {
    var vs = compile(gl, gl.VERTEX_SHADER, VERT, defines);
    var fs = compile(gl, gl.FRAGMENT_SHADER, fragSrc, defines);
    var p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Gargantua: error enlazando programa\n' + gl.getProgramInfoLog(p));
    }
    // cache de uniforms
    var u = {};
    var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
    p.u = u;
    return p;
  }

  function makeTarget(gl, internalFormat, type) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return {
      tex: tex, fbo: fbo, w: 0, h: 0,
      internalFormat: internalFormat, type: type,
      resize: function (w, h) {
        if (this.w === w && this.h === h) return;
        this.w = w; this.h = h;
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, this.internalFormat, w, h, 0,
                      gl.RGBA, this.type, null);
      },
      dispose: function () { gl.deleteTexture(this.tex); gl.deleteFramebuffer(this.fbo); }
    };
  }

  /* ------------------------------------------------------------------ */
  /*  API                                                                */
  /* ------------------------------------------------------------------ */

  var DEFAULTS = {
    // camara
    distance:     26.0,   // en radios de Schwarzschild
    inclination:  0.12,   // radianes sobre el plano del disco (~7 grados)
    azimuth:      0.0,
    fov:          46.0,   // grados

    // disco
    diskIn:        3.0,   // ISCO de Schwarzschild = 3 rs
    diskOut:      13.0,
    diskThickness: 0.14,
    spin:          2.6,   // velocidad de rotacion del disco
    doppler:       0.0,   // 0 = look de la pelicula (disco simetrico)
    diskGain:      0.42,

    // cielo
    starGain:      1.0,

    // render
    steps:       260,     // pasos de integracion de la geodesica
    exposure:      1.05,
    bloom:         0.85,
    aberration:    0.0025,
    vignette:      0.62,
    grain:         0.010,

    // encuadre: en pantallas verticales el campo de vision se calcula sobre la
    // altura, asi que el disco se sale por los lados. autoFrame aleja la camara
    // lo justo para que siga entrando, y respeta el zoom del usuario.
    autoFrame:     true,
    frameFit:      0.62,  // fraccion del disco que debe caber a lo ancho
    shiftX:        0.0,   // corre el agujero a la derecha (+) o izquierda (-), en fraccion del ancho
    shiftY:        0.0,   // lo sube (+) o baja (-), en fraccion del alto

    // comportamiento
    autoRotate:    0.018, // rad/s
    interactive:   true,
    zoom:          true,  // rueda = acercar. false = la rueda y el swipe vertical hacen scroll de la pagina
    parallax:      true,
    pixelRatio:    null,  // null = auto (capado a 1.75)
    adaptive:      true,  // baja la resolucion si el equipo no da
    respectReducedMotion: true,
    onError:       null
  };

  function create(container, options) {
    if (!container) throw new Error('Gargantua.create: falta el contenedor');
    var o = {};
    for (var k in DEFAULTS) o[k] = DEFAULTS[k];
    for (var k2 in (options || {})) o[k2] = options[k2];

    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    container.appendChild(canvas);

    var gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance'
    });

    if (!gl) {
      var msg = 'Se necesita WebGL2 para renderizar el agujero negro.';
      if (o.onError) o.onError(new Error(msg));
      canvas.remove();
      container.setAttribute('data-gargantua-error', msg);
      return null;
    }

    // HDR si el equipo lo permite; si no, codificamos con Reinhard en 8 bits
    var hdr = !!(gl.getExtension('EXT_color_buffer_float') ||
                 gl.getExtension('EXT_color_buffer_half_float'));
    var fmt  = hdr ? gl.RGBA16F : gl.RGBA8;
    var type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    var defines = hdr ? '' : '#define ENCODE8 1\n';

    var progScene, progBright, progDown, progBlur, progComp;
    try {
      progScene  = program(gl, FRAG_SCENE,     defines);
      progBright = program(gl, FRAG_BRIGHT,    defines);
      progDown   = program(gl, FRAG_DOWN,      defines);
      progBlur   = program(gl, FRAG_BLUR,      defines);
      progComp   = program(gl, FRAG_COMPOSITE, defines);
    } catch (err) {
      if (o.onError) o.onError(err); else console.error(err);
      canvas.remove();
      return null;
    }

    var vao = gl.createVertexArray();   // sin atributos, todo desde gl_VertexID

    var scene = makeTarget(gl, fmt, type);
    var levels = [];
    for (var i = 0; i < 3; i++) {
      levels.push({ a: makeTarget(gl, fmt, type), b: makeTarget(gl, fmt, type) });
    }

    /* --------------------------- estado --------------------------- */

    var reduced = o.respectReducedMotion &&
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var state = {
      azimuth: o.azimuth,
      inclination: o.inclination,
      distance: o.distance,
      targetAz: o.azimuth,
      targetInc: o.inclination,
      targetDist: o.distance,
      parallaxX: 0, parallaxY: 0,
      pointerX: 0, pointerY: 0
    };

    var scale = 1.0;             // escala adaptativa de resolucion
    var frameAvg = 16.0;
    var time = 0;
    var last = 0;
    var raf = 0;
    var running = false;
    var visible = true;
    var destroyed = false;
    var W = 1, H = 1;

    /* --------------------------- tamano --------------------------- */

    function dpr() {
      if (o.pixelRatio) return o.pixelRatio;
      return Math.min(window.devicePixelRatio || 1, 1.75);
    }

    function resize() {
      var rect = container.getBoundingClientRect();
      var cw = Math.max(1, Math.round(rect.width));
      var ch = Math.max(1, Math.round(rect.height));
      var w = Math.max(1, Math.round(cw * dpr() * scale));
      var h = Math.max(1, Math.round(ch * dpr() * scale));
      if (w === W && h === H) return;
      W = w; H = h;
      canvas.width = w;
      canvas.height = h;
      scene.resize(w, h);
      for (var i = 0; i < levels.length; i++) {
        var d = Math.pow(2, i + 1);
        var lw = Math.max(1, Math.round(w / d));
        var lh = Math.max(1, Math.round(h / d));
        levels[i].a.resize(lw, lh);
        levels[i].b.resize(lw, lh);
      }
    }

    var ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { resize(); });
      ro.observe(container);
    } else {
      window.addEventListener('resize', resize);
    }

    /* ------------------------ interaccion ------------------------ */

    var dragging = false, lastX = 0, lastY = 0, pid = null;
    var listeners = [];

    function on(el, ev, fn, opts) {
      el.addEventListener(ev, fn, opts);
      listeners.push([el, ev, fn, opts]);
    }

    if (o.interactive) {
      // sin zoom el navegador conserva el scroll vertical tactil; arrastrar en
      // horizontal sigue orbitando
      canvas.style.touchAction = o.zoom ? 'none' : 'pan-y';
      canvas.style.cursor = 'grab';

      on(canvas, 'pointerdown', function (e) {
        dragging = true; pid = e.pointerId;
        lastX = e.clientX; lastY = e.clientY;
        canvas.setPointerCapture(pid);
        canvas.style.cursor = 'grabbing';
      });

      on(window, 'pointermove', function (e) {
        var rect = container.getBoundingClientRect();
        state.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        state.pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        if (!dragging || e.pointerId !== pid) return;
        state.targetAz -= (e.clientX - lastX) * 0.005;
        state.targetInc = Math.max(-1.35, Math.min(1.35,
          state.targetInc + (e.clientY - lastY) * 0.0035));
        lastX = e.clientX; lastY = e.clientY;
      });

      function endDrag(e) {
        if (e.pointerId !== pid) return;
        dragging = false; pid = null;
        canvas.style.cursor = 'grab';
      }
      on(window, 'pointerup', endDrag);
      // el navegador cancela el puntero cuando toma el gesto para hacer scroll
      on(window, 'pointercancel', endDrag);

      if (o.zoom) {
        on(canvas, 'wheel', function (e) {
          e.preventDefault();
          state.targetDist = Math.max(8.0, Math.min(90.0,
            state.targetDist * Math.exp(e.deltaY * 0.0009)));
        }, { passive: false });
      }
    }

    /* -------------------------- visibilidad -------------------------- */

    var io = null;
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) start(); else stop();
      }, { threshold: 0 });
      io.observe(container);
    }

    on(document, 'visibilitychange', function () {
      if (document.hidden) stop(); else if (visible) start();
    });

    /* ---------------------------- render ---------------------------- */

    function drawFullscreen() {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function bindTarget(t) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.w, t.h);
    }

    // Multiplicador de distancia para que el disco entre a lo ancho.
    // Vale 1 en pantallas apaisadas y solo crece cuando el viewport se estrecha.
    function frameScale() {
      if (!o.autoFrame) return 1;
      var aspect = W / H;
      var t = Math.tan(o.fov * Math.PI / 360);
      var need = (o.diskOut * o.frameFit) / Math.max(aspect * t, 1e-3);
      return Math.max(1, need / o.distance);
    }

    function camera() {
      var ci = Math.cos(state.inclination), si = Math.sin(state.inclination);
      var ca = Math.cos(state.azimuth), sa = Math.sin(state.azimuth);
      var d = state.distance * frameScale();
      var pos = [d * ci * ca, d * si, d * ci * sa];

      // mirar al origen
      var f = [-pos[0], -pos[1], -pos[2]];
      var fl = Math.hypot(f[0], f[1], f[2]);
      f = [f[0] / fl, f[1] / fl, f[2] / fl];

      var up = [0, 1, 0];
      var r = [f[1] * up[2] - f[2] * up[1],
               f[2] * up[0] - f[0] * up[2],
               f[0] * up[1] - f[1] * up[0]];
      var rl = Math.hypot(r[0], r[1], r[2]) || 1;
      r = [r[0] / rl, r[1] / rl, r[2] / rl];

      var u = [r[1] * f[2] - r[2] * f[1],
               r[2] * f[0] - r[0] * f[2],
               r[0] * f[1] - r[1] * f[0]];

      return { pos: pos, basis: [r[0], r[1], r[2], u[0], u[1], u[2], f[0], f[1], f[2]] };
    }

    function frame(now) {
      if (destroyed) return;
      raf = requestAnimationFrame(frame);

      var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      time += reduced ? dt * 0.15 : dt;

      // resolucion adaptativa
      if (o.adaptive) {
        frameAvg += ((now ? dt * 1000 : 16) - frameAvg) * 0.05;
        if (frameAvg > 26 && scale > 0.55) { scale = Math.max(0.55, scale - 0.06); resize(); }
        else if (frameAvg < 15 && scale < 1.0) { scale = Math.min(1.0, scale + 0.02); resize(); }
      }

      // camara suavizada
      if (!dragging && !reduced) state.targetAz += o.autoRotate * dt;
      if (o.parallax && !dragging) {
        state.parallaxX += (state.pointerX * 0.05 - state.parallaxX) * 0.05;
        state.parallaxY += (state.pointerY * 0.03 - state.parallaxY) * 0.05;
      }
      state.azimuth     += (state.targetAz + state.parallaxX - state.azimuth) * 0.08;
      state.inclination += (state.targetInc + state.parallaxY - state.inclination) * 0.08;
      state.distance    += (state.targetDist - state.distance) * 0.08;

      var cam = camera();

      /* --- 1. escena --- */
      gl.bindVertexArray(vao);
      gl.useProgram(progScene);
      bindTarget(scene);
      var us = progScene.u;
      gl.uniform2f(us.uRes, scene.w, scene.h);
      gl.uniform1f(us.uTime, time);
      gl.uniform3f(us.uCamPos, cam.pos[0], cam.pos[1], cam.pos[2]);
      gl.uniformMatrix3fv(us.uCamBasis, false, cam.basis);
      gl.uniform1f(us.uTanHalfFov, Math.tan(o.fov * Math.PI / 360));
      gl.uniform1i(us.uSteps, Math.min(512, o.steps | 0));
      gl.uniform1f(us.uDiskIn, o.diskIn);
      gl.uniform1f(us.uDiskOut, o.diskOut);
      gl.uniform1f(us.uDiskThick, o.diskThickness);
      gl.uniform1f(us.uSpin, o.spin);
      gl.uniform1f(us.uDoppler, o.doppler);
      gl.uniform1f(us.uDiskGain, o.diskGain);
      gl.uniform1f(us.uStarGain, o.starGain);
      gl.uniform2f(us.uShift, o.shiftX, o.shiftY);
      gl.uniform1f(us.uEscape, Math.max(50.0, Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]) * 1.7));
      drawFullscreen();

      /* --- 2. brillos --- */
      gl.useProgram(progBright);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.uniform1i(progBright.u.uTex, 0);
      gl.uniform1f(progBright.u.uThreshold, 1.0);
      gl.uniform1f(progBright.u.uKnee, 0.6);
      bindTarget(levels[0].a);
      drawFullscreen();

      /* --- 3. cadena de desenfoque --- */
      for (var i = 0; i < levels.length; i++) {
        var lv = levels[i];
        if (i > 0) {
          gl.useProgram(progDown);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, levels[i - 1].a.tex);
          gl.uniform1i(progDown.u.uTex, 0);
          gl.uniform2f(progDown.u.uTexel, 1 / levels[i - 1].a.w, 1 / levels[i - 1].a.h);
          bindTarget(lv.a);
          drawFullscreen();
        }
        gl.useProgram(progBlur);
        gl.uniform1i(progBlur.u.uTex, 0);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, lv.a.tex);
        gl.uniform2f(progBlur.u.uDir, 1 / lv.a.w, 0);
        bindTarget(lv.b);
        drawFullscreen();

        gl.bindTexture(gl.TEXTURE_2D, lv.b.tex);
        gl.uniform2f(progBlur.u.uDir, 0, 1 / lv.a.h);
        bindTarget(lv.a);
        drawFullscreen();
      }

      /* --- 4. composicion a pantalla --- */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(progComp);
      var uc = progComp.u;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, levels[0].a.tex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, levels[1].a.tex);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, levels[2].a.tex);
      gl.uniform1i(uc.uScene, 0);
      gl.uniform1i(uc.uBloom0, 1);
      gl.uniform1i(uc.uBloom1, 2);
      gl.uniform1i(uc.uBloom2, 3);
      gl.uniform1f(uc.uExposure, o.exposure);
      gl.uniform1f(uc.uBloom, o.bloom);
      gl.uniform1f(uc.uAberration, o.aberration);
      gl.uniform1f(uc.uVignette, o.vignette);
      gl.uniform1f(uc.uGrain, o.grain);
      gl.uniform1f(uc.uTime, time);
      drawFullscreen();
    }

    function start() {
      if (running || destroyed) return;
      running = true; last = 0;
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
    }

    resize();
    start();

    /* ---------------------------- salida ---------------------------- */

    return {
      canvas: canvas,
      options: o,

      /** Cambia parametros en caliente: bh.set({ doppler: 0.3, spin: 14 }) */
      set: function (patch) {
        for (var key in patch) o[key] = patch[key];
        if ('distance' in patch)    state.targetDist = patch.distance;
        if ('inclination' in patch) state.targetInc = patch.inclination;
        if ('azimuth' in patch)     state.targetAz = patch.azimuth;
        return this;
      },

      /** 'low' | 'medium' | 'high' | 'ultra' */
      quality: function (level) {
        var presets = {
          low:    { steps: 150, pixelRatio: 1.0,  bloom: 0.7 },
          medium: { steps: 220, pixelRatio: 1.25, bloom: 0.85 },
          high:   { steps: 300, pixelRatio: 1.75, bloom: 0.85 },
          ultra:  { steps: 440, pixelRatio: 2.0,  bloom: 0.9 }
        };
        var p = presets[level];
        if (p) { this.set(p); W = H = 0; resize(); }
        return this;
      },

      start: start,
      stop: stop,

      /**
       * Camara tal como se dibuja: posicion, base (right, up, forward) y
       * tan(fov/2). Sirve para proyectar objetos 3D encima del agujero (sandbox).
       */
      getCamera: function () {
        var c = camera();
        return { pos: c.pos, basis: c.basis, tanHalfFov: Math.tan(o.fov * Math.PI / 360), shiftX: o.shiftX, shiftY: o.shiftY };
      },

      /** Orbita la camara como si se arrastrara dx, dy pixeles. */
      orbitBy: function (dx, dy) {
        state.targetAz -= dx * 0.005;
        state.targetInc = Math.max(-1.35, Math.min(1.35, state.targetInc + dy * 0.0035));
        return this;
      },

      destroy: function () {
        destroyed = true;
        stop();
        if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
        if (io) io.disconnect();
        for (var i = 0; i < listeners.length; i++) {
          listeners[i][0].removeEventListener(listeners[i][1], listeners[i][2], listeners[i][3]);
        }
        listeners.length = 0;
        scene.dispose();
        for (var j = 0; j < levels.length; j++) { levels[j].a.dispose(); levels[j].b.dispose(); }
        [progScene, progBright, progDown, progBlur, progComp].forEach(function (p) {
          gl.deleteProgram(p);
        });
        gl.deleteVertexArray(vao);
        var ext = gl.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
        canvas.remove();
      }
    };
  }

  return { create: create, defaults: DEFAULTS };
});
