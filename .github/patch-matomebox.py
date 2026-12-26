import pathlib, re
a = pathlib.Path('work/www/app.js'); s = a.read_text()
s = s.replace("function imageUrl(s) { return /^[a-f0-9-]+\\.jpg$/.test(s || '') ? '/media/' + s : ''; }",
              "function imageUrl(s) { if(/^(https?:|data:)/.test(s||''))return s; return /^[a-f0-9-]+\\.jpg$/.test(s || '') ? '/media/' + s : ''; }")
start = s.find("var browserFetch=")
end_marker = "browserFetch.insertAdjacentElement('afterend',manualPhoto);"
end = s.find(end_marker)
if start >= 0 and end > start:
    s = s[:start] + s[end + len(end_marker):]
s = s.replace('actions.append(retry,manual)', 'actions.append(retry)')
a.write_text(s)
print('remove-buttons', 'browserFetch' not in s and 'manualPhoto' not in s)
print('imageUrl patch', 'https?:|data:' in s)

# Safe area (iPhone notch / Dynamic Island / home indicator):
# viewport-fit=cover is required for env(safe-area-inset-*) to be non-zero.
idx = pathlib.Path('work/www/index.html'); h = idx.read_text()
if 'viewport-fit=cover' not in h:
    h = h.replace('initial-scale=1', 'initial-scale=1,viewport-fit=cover')
    idx.write_text(h)
print('viewport-fit cover', 'viewport-fit=cover' in idx.read_text())

css = pathlib.Path('work/www/style.css'); c = css.read_text()
safe = (
    '\n/* iOS safe area */'
    '\nbody{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);'
    'padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)}'
    '\n#app{height:100%}'
    '\n.toolbar{padding-top:8px}'
    '\n.editbar{padding-top:5px}'
    '\n.modal{padding-top:calc(14px + env(safe-area-inset-top,0px));'
    'padding-bottom:calc(14px + env(safe-area-inset-bottom,0px))}'
    '\n.toast{bottom:calc(var(--ad-height) + 14px + env(safe-area-inset-bottom,0px))}\n'
)
if 'iOS safe area' not in c:
    css.write_text(c + safe)
print('safe-area patch', 'safe-area-inset-top' in css.read_text())

# iOS input fixes: CSP blocks injected <style>, so append to style.css.
css2 = pathlib.Path('work/www/style.css'); c2 = css2.read_text()
fix = ('\n/* iOS input fixes */'
       '\ninput,textarea{-webkit-user-select:text!important;user-select:text!important;-webkit-touch-callout:default!important}'
       '\ninput:focus,textarea:focus,button:focus{outline:none!important;box-shadow:none!important;border-color:inherit!important}\n')
if 'iOS input fixes' not in c2:
    css2.write_text(c2 + fix)
print('input fixes', 'iOS input fixes' in css2.read_text())
