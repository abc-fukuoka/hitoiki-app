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
