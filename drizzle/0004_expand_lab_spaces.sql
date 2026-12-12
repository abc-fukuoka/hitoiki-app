CREATE TABLE s17_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s17_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s17_visit_days ON s17_days(day,uid);
--> statement-breakpoint
CREATE TABLE s17_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s17_owner_auth_audit_time ON s17_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s17_forum_thread ON s17_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s17_forum_author ON s17_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s17_forum_recent ON s17_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s17_forum_nick_history ON s17_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_likes(post INTEGER NOT NULL REFERENCES s17_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s17_forum_contact_recent ON s17_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s17_forum_post_history AFTER INSERT ON s17_forum_posts BEGIN
  INSERT INTO s17_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s17_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s17_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s17_forum_edit_history AFTER UPDATE OF nick ON s17_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s17_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s17_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s17_forum_promote_replies BEFORE DELETE ON s17_forum_posts BEGIN
  UPDATE s17_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s17_ops_audit_at ON s17_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s17_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s18_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s18_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s18_visit_days ON s18_days(day,uid);
--> statement-breakpoint
CREATE TABLE s18_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s18_owner_auth_audit_time ON s18_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s18_forum_thread ON s18_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s18_forum_author ON s18_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s18_forum_recent ON s18_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s18_forum_nick_history ON s18_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_likes(post INTEGER NOT NULL REFERENCES s18_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s18_forum_contact_recent ON s18_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s18_forum_post_history AFTER INSERT ON s18_forum_posts BEGIN
  INSERT INTO s18_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s18_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s18_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s18_forum_edit_history AFTER UPDATE OF nick ON s18_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s18_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s18_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s18_forum_promote_replies BEFORE DELETE ON s18_forum_posts BEGIN
  UPDATE s18_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s18_ops_audit_at ON s18_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s18_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s19_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s19_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s19_visit_days ON s19_days(day,uid);
--> statement-breakpoint
CREATE TABLE s19_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s19_owner_auth_audit_time ON s19_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s19_forum_thread ON s19_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s19_forum_author ON s19_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s19_forum_recent ON s19_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s19_forum_nick_history ON s19_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_likes(post INTEGER NOT NULL REFERENCES s19_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s19_forum_contact_recent ON s19_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s19_forum_post_history AFTER INSERT ON s19_forum_posts BEGIN
  INSERT INTO s19_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s19_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s19_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s19_forum_edit_history AFTER UPDATE OF nick ON s19_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s19_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s19_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s19_forum_promote_replies BEFORE DELETE ON s19_forum_posts BEGIN
  UPDATE s19_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s19_ops_audit_at ON s19_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s19_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s20_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s20_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s20_visit_days ON s20_days(day,uid);
--> statement-breakpoint
CREATE TABLE s20_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s20_owner_auth_audit_time ON s20_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s20_forum_thread ON s20_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s20_forum_author ON s20_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s20_forum_recent ON s20_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s20_forum_nick_history ON s20_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_likes(post INTEGER NOT NULL REFERENCES s20_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s20_forum_contact_recent ON s20_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s20_forum_post_history AFTER INSERT ON s20_forum_posts BEGIN
  INSERT INTO s20_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s20_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s20_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s20_forum_edit_history AFTER UPDATE OF nick ON s20_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s20_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s20_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s20_forum_promote_replies BEFORE DELETE ON s20_forum_posts BEGIN
  UPDATE s20_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s20_ops_audit_at ON s20_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s20_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s21_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s21_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s21_visit_days ON s21_days(day,uid);
--> statement-breakpoint
CREATE TABLE s21_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s21_owner_auth_audit_time ON s21_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s21_forum_thread ON s21_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s21_forum_author ON s21_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s21_forum_recent ON s21_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s21_forum_nick_history ON s21_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_likes(post INTEGER NOT NULL REFERENCES s21_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s21_forum_contact_recent ON s21_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s21_forum_post_history AFTER INSERT ON s21_forum_posts BEGIN
  INSERT INTO s21_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s21_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s21_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s21_forum_edit_history AFTER UPDATE OF nick ON s21_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s21_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s21_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s21_forum_promote_replies BEFORE DELETE ON s21_forum_posts BEGIN
  UPDATE s21_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s21_ops_audit_at ON s21_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s21_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s22_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s22_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s22_visit_days ON s22_days(day,uid);
--> statement-breakpoint
CREATE TABLE s22_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s22_owner_auth_audit_time ON s22_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s22_forum_thread ON s22_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s22_forum_author ON s22_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s22_forum_recent ON s22_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s22_forum_nick_history ON s22_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_likes(post INTEGER NOT NULL REFERENCES s22_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s22_forum_contact_recent ON s22_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s22_forum_post_history AFTER INSERT ON s22_forum_posts BEGIN
  INSERT INTO s22_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s22_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s22_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s22_forum_edit_history AFTER UPDATE OF nick ON s22_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s22_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s22_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s22_forum_promote_replies BEFORE DELETE ON s22_forum_posts BEGIN
  UPDATE s22_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s22_ops_audit_at ON s22_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s22_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s23_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s23_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s23_visit_days ON s23_days(day,uid);
--> statement-breakpoint
CREATE TABLE s23_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s23_owner_auth_audit_time ON s23_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s23_forum_thread ON s23_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s23_forum_author ON s23_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s23_forum_recent ON s23_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s23_forum_nick_history ON s23_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_likes(post INTEGER NOT NULL REFERENCES s23_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s23_forum_contact_recent ON s23_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s23_forum_post_history AFTER INSERT ON s23_forum_posts BEGIN
  INSERT INTO s23_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s23_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s23_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s23_forum_edit_history AFTER UPDATE OF nick ON s23_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s23_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s23_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s23_forum_promote_replies BEFORE DELETE ON s23_forum_posts BEGIN
  UPDATE s23_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s23_ops_audit_at ON s23_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s23_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s24_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s24_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s24_visit_days ON s24_days(day,uid);
--> statement-breakpoint
CREATE TABLE s24_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s24_owner_auth_audit_time ON s24_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s24_forum_thread ON s24_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s24_forum_author ON s24_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s24_forum_recent ON s24_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s24_forum_nick_history ON s24_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_likes(post INTEGER NOT NULL REFERENCES s24_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s24_forum_contact_recent ON s24_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s24_forum_post_history AFTER INSERT ON s24_forum_posts BEGIN
  INSERT INTO s24_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s24_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s24_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s24_forum_edit_history AFTER UPDATE OF nick ON s24_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s24_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s24_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s24_forum_promote_replies BEFORE DELETE ON s24_forum_posts BEGIN
  UPDATE s24_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s24_ops_audit_at ON s24_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s24_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s25_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s25_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s25_visit_days ON s25_days(day,uid);
--> statement-breakpoint
CREATE TABLE s25_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s25_owner_auth_audit_time ON s25_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s25_forum_thread ON s25_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s25_forum_author ON s25_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s25_forum_recent ON s25_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s25_forum_nick_history ON s25_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_likes(post INTEGER NOT NULL REFERENCES s25_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s25_forum_contact_recent ON s25_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s25_forum_post_history AFTER INSERT ON s25_forum_posts BEGIN
  INSERT INTO s25_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s25_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s25_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s25_forum_edit_history AFTER UPDATE OF nick ON s25_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s25_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s25_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s25_forum_promote_replies BEFORE DELETE ON s25_forum_posts BEGIN
  UPDATE s25_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s25_ops_audit_at ON s25_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s25_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s26_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s26_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s26_visit_days ON s26_days(day,uid);
--> statement-breakpoint
CREATE TABLE s26_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s26_owner_auth_audit_time ON s26_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s26_forum_thread ON s26_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s26_forum_author ON s26_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s26_forum_recent ON s26_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s26_forum_nick_history ON s26_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_likes(post INTEGER NOT NULL REFERENCES s26_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s26_forum_contact_recent ON s26_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s26_forum_post_history AFTER INSERT ON s26_forum_posts BEGIN
  INSERT INTO s26_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s26_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s26_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s26_forum_edit_history AFTER UPDATE OF nick ON s26_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s26_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s26_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s26_forum_promote_replies BEFORE DELETE ON s26_forum_posts BEGIN
  UPDATE s26_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s26_ops_audit_at ON s26_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s26_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s27_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s27_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s27_visit_days ON s27_days(day,uid);
--> statement-breakpoint
CREATE TABLE s27_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s27_owner_auth_audit_time ON s27_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s27_forum_thread ON s27_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s27_forum_author ON s27_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s27_forum_recent ON s27_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s27_forum_nick_history ON s27_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_likes(post INTEGER NOT NULL REFERENCES s27_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s27_forum_contact_recent ON s27_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s27_forum_post_history AFTER INSERT ON s27_forum_posts BEGIN
  INSERT INTO s27_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s27_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s27_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s27_forum_edit_history AFTER UPDATE OF nick ON s27_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s27_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s27_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s27_forum_promote_replies BEFORE DELETE ON s27_forum_posts BEGIN
  UPDATE s27_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s27_ops_audit_at ON s27_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s27_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s28_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s28_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s28_visit_days ON s28_days(day,uid);
--> statement-breakpoint
CREATE TABLE s28_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s28_owner_auth_audit_time ON s28_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s28_forum_thread ON s28_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s28_forum_author ON s28_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s28_forum_recent ON s28_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s28_forum_nick_history ON s28_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_likes(post INTEGER NOT NULL REFERENCES s28_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s28_forum_contact_recent ON s28_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s28_forum_post_history AFTER INSERT ON s28_forum_posts BEGIN
  INSERT INTO s28_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s28_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s28_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s28_forum_edit_history AFTER UPDATE OF nick ON s28_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s28_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s28_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s28_forum_promote_replies BEFORE DELETE ON s28_forum_posts BEGIN
  UPDATE s28_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s28_ops_audit_at ON s28_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s28_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s29_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s29_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s29_visit_days ON s29_days(day,uid);
--> statement-breakpoint
CREATE TABLE s29_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s29_owner_auth_audit_time ON s29_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s29_forum_thread ON s29_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s29_forum_author ON s29_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s29_forum_recent ON s29_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s29_forum_nick_history ON s29_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_likes(post INTEGER NOT NULL REFERENCES s29_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s29_forum_contact_recent ON s29_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s29_forum_post_history AFTER INSERT ON s29_forum_posts BEGIN
  INSERT INTO s29_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s29_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s29_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s29_forum_edit_history AFTER UPDATE OF nick ON s29_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s29_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s29_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s29_forum_promote_replies BEFORE DELETE ON s29_forum_posts BEGIN
  UPDATE s29_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s29_ops_audit_at ON s29_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s29_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s30_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s30_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s30_visit_days ON s30_days(day,uid);
--> statement-breakpoint
CREATE TABLE s30_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s30_owner_auth_audit_time ON s30_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s30_forum_thread ON s30_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s30_forum_author ON s30_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s30_forum_recent ON s30_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s30_forum_nick_history ON s30_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_likes(post INTEGER NOT NULL REFERENCES s30_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s30_forum_contact_recent ON s30_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s30_forum_post_history AFTER INSERT ON s30_forum_posts BEGIN
  INSERT INTO s30_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s30_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s30_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s30_forum_edit_history AFTER UPDATE OF nick ON s30_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s30_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s30_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s30_forum_promote_replies BEFORE DELETE ON s30_forum_posts BEGIN
  UPDATE s30_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s30_ops_audit_at ON s30_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s30_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s31_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s31_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s31_visit_days ON s31_days(day,uid);
--> statement-breakpoint
CREATE TABLE s31_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s31_owner_auth_audit_time ON s31_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s31_forum_thread ON s31_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s31_forum_author ON s31_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s31_forum_recent ON s31_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s31_forum_nick_history ON s31_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_likes(post INTEGER NOT NULL REFERENCES s31_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s31_forum_contact_recent ON s31_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s31_forum_post_history AFTER INSERT ON s31_forum_posts BEGIN
  INSERT INTO s31_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s31_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s31_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s31_forum_edit_history AFTER UPDATE OF nick ON s31_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s31_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s31_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s31_forum_promote_replies BEFORE DELETE ON s31_forum_posts BEGIN
  UPDATE s31_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s31_ops_audit_at ON s31_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s31_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s32_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s32_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s32_visit_days ON s32_days(day,uid);
--> statement-breakpoint
CREATE TABLE s32_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s32_owner_auth_audit_time ON s32_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s32_forum_thread ON s32_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s32_forum_author ON s32_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s32_forum_recent ON s32_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s32_forum_nick_history ON s32_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_likes(post INTEGER NOT NULL REFERENCES s32_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s32_forum_contact_recent ON s32_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s32_forum_post_history AFTER INSERT ON s32_forum_posts BEGIN
  INSERT INTO s32_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s32_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s32_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s32_forum_edit_history AFTER UPDATE OF nick ON s32_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s32_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s32_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s32_forum_promote_replies BEFORE DELETE ON s32_forum_posts BEGIN
  UPDATE s32_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s32_ops_audit_at ON s32_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s32_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
ALTER TABLE s17_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s18_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s19_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s20_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s21_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s22_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s23_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s24_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s25_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s26_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s27_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s28_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s29_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s30_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s31_forum_posts ADD COLUMN badge TEXT;
--> statement-breakpoint
ALTER TABLE s32_forum_posts ADD COLUMN badge TEXT;
