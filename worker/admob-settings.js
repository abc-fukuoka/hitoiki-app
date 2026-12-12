const fields = ['androidApp', 'androidBanner', 'androidLaunch', 'androidReturn',
  'iosApp', 'iosBanner', 'iosLaunch', 'iosReturn'];
const read = db => db.prepare("SELECT data FROM ops_items WHERE section='admob-private' AND id='current'").first();

export async function admobSettings(ctx, body) {
  const previous = await read(ctx.db);
  const existing = previous ? JSON.parse(previous.data) : {mode:'test'};
  if (!body) return ctx.json({settings:existing,connected:false});
  if (body.mode !== 'test' && body.mode !== 'production') return ctx.json({error:'広告モードを確認してください。'},400);
  const settings = {mode:body.mode};
  for (const key of fields) {
    if (typeof body[key] !== 'string') return ctx.json({error:'広告IDを確認してください。'},400);
    const value = body[key].trim();
    const pattern = key.endsWith('App') ? /^ca-app-pub-\d{16}~\d{10}$/ : /^ca-app-pub-\d{16}\/\d{10}$/;
    if (value && !pattern.test(value)) return ctx.json({error:'広告IDの形式を確認してください。'},400);
    if (value) settings[key] = value;
  }
  await ctx.db.batch([
    ctx.db.prepare("INSERT INTO ops_items(section,id,data) VALUES('admob-private','current',?) ON CONFLICT(section,id) DO UPDATE SET data=excluded.data").bind(JSON.stringify(settings)),
    ctx.db.prepare("INSERT INTO ops_audit(at,op,section,target) VALUES(?,'save','admob','configuration')").bind(ctx.now)
  ]);
  return ctx.json({settings,connected:false});
}
