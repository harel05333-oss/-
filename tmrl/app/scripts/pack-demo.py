# Packs the Expo web export into one self-contained HTML page.
import base64, glob, os, re, sys
src = sys.argv[1]; out = sys.argv[2]
js = open(glob.glob(os.path.join(src, '_expo/static/js/web/entry-*.js'))[0]).read()
def data_uri(m):
    path = os.path.join(src, m.group(1).lstrip('/'))
    mime = 'font/ttf' if path.endswith('.ttf') else 'image/png'
    return '"data:%s;base64,%s"' % (mime, base64.b64encode(open(path, 'rb').read()).decode())
js = re.sub(r'"(/assets/[^"]+)"', data_uri, js)
js = js.replace('</script', '<\\/script')
html = '''<!DOCTYPE html>
<html lang="he">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TMRL – הדגמה</title>
<meta name="claude:search" content="A clickable demo of TMRL, a running and strength coaching app in Hebrew. Sign in as the coach or as an athlete, see the weekly plan, workout results with splits and a route map, the workout builder, the exercise library and a simulated GPS run. Sample data only, kept in the browser.">
<style>
html,body{height:100%;margin:0;background:#0a0c10}
body{overflow:hidden}
#root{display:flex;height:100%;flex:1;max-width:480px;margin:0 auto;border-inline:1px solid #1f2937}
#boot{margin:auto;color:#9ca3af;font:16px system-ui,sans-serif;text-align:center}
#boot b{display:block;color:#3b82f6;font-size:32px;letter-spacing:4px;margin-bottom:8px}
</style>
</head>
<body>
<div id="root"><div id="boot"><b>TMRL</b>טוען את ההדגמה…</div></div>
<script>
// The app routes by path; start it at its home screen whatever URL the page is served at.
try { if (location.pathname !== '/') history.replaceState(null, '', '/'); } catch (e) {}
</script>
<script>
''' + js + '''
</script>
</body>
</html>
'''
open(out, 'w').write(html)
print(len(html))
