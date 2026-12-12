CREATE TABLE visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX visit_days ON days(day,uid);
--> statement-breakpoint
CREATE TABLE ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE board_principals(uid TEXT PRIMARY KEY, principal TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX board_principals_match ON board_principals(principal,uid);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS owner_auth (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 principal TEXT NOT NULL,
 secret TEXT NOT NULL,
 enrolled INTEGER NOT NULL DEFAULT 0,
 pending_at INTEGER NOT NULL,
 last_step INTEGER NOT NULL DEFAULT -1,
 attempts INTEGER NOT NULL DEFAULT 0,
 window_start INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS owner_session (
 token_hash TEXT PRIMARY KEY,
 principal TEXT NOT NULL,
 issued INTEGER NOT NULL,
 seen INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS owner_auth_audit_time ON owner_auth_audit(at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS owner_session_expiry ON owner_session(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS forum_thread ON forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS forum_author ON forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS forum_recent ON forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS forum_nick_history ON forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_likes(post INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS forum_contact_recent ON forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS forum_post_history AFTER INSERT ON forum_posts BEGIN
  INSERT INTO forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS forum_edit_history AFTER UPDATE OF nick ON forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS forum_promote_replies BEFORE DELETE ON forum_posts BEGIN
  UPDATE forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ops_audit_at ON ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS budget_days (
  day TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  reads INTEGER NOT NULL DEFAULT 0,
  writes INTEGER NOT NULL DEFAULT 0,
  transfer INTEGER NOT NULL DEFAULT 0,
  warning INTEGER NOT NULL DEFAULT 0
);
