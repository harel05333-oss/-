// מעתיק את האפליקציה מ-../barorun ל-www, עם גופן מקומי וגשר ל-iOS
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'barorun'), out = path.join(__dirname, 'www'), font = path.join(__dirname, 'node_modules/@fontsource/playpen-sans-hebrew/files');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const f of ['app.js', 'data.js', 'engine.js', 'figure.js', 'icons.js', 'styles.css', 'icon-180.png', 'icon-192.png']) fs.copyFileSync(path.join(src, f), path.join(out, f));
fs.copyFileSync(path.join(__dirname, 'native.js'), path.join(out, 'native.js'));
const range = { hebrew: 'U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F', latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-200B,U+2011-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' };
let css = '';
for (const w of [400, 600, 700, 800]) for (const s of ['hebrew', 'latin']) {
  const f = `playpen-sans-hebrew-${s}-${w}-normal.woff2`; fs.copyFileSync(path.join(font, f), path.join(out, 'fonts', f));
  css += `@font-face{font-family:"Playpen Sans Hebrew";font-weight:${w};font-display:block;src:url(fonts/${f}) format("woff2");unicode-range:${range[s]}}\n`;
}
fs.writeFileSync(path.join(out, 'fonts.css'), css);
let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
const swap = (a, b) => { if (!a.test(html)) throw new Error(`index.html changed: ${a}`); html = html.replace(a, b); };
swap(/<link rel="stylesheet" href="https:\/\/fonts[^>]+>/, '<link rel="stylesheet" href="fonts.css">');
swap(/<link rel="manifest"[^>]+>\n/, '');
swap(/<script src="data\.js"><\/script>/, '<script src="native.js"></script>\n<script src="data.js"></script>');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('www ready');
