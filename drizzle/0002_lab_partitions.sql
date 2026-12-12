CREATE TABLE lab_spaces(slot INTEGER PRIMARY KEY, visitor TEXT NOT NULL UNIQUE, touched INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE s1_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s1_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s1_visit_days ON s1_days(day,uid);
--> statement-breakpoint
CREATE TABLE s1_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s1_owner_auth_audit_time ON s1_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s1_forum_thread ON s1_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s1_forum_author ON s1_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s1_forum_recent ON s1_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s1_forum_nick_history ON s1_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_likes(post INTEGER NOT NULL REFERENCES s1_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s1_forum_contact_recent ON s1_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s1_forum_post_history AFTER INSERT ON s1_forum_posts BEGIN
  INSERT INTO s1_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s1_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s1_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s1_forum_edit_history AFTER UPDATE OF nick ON s1_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s1_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s1_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s1_forum_promote_replies BEFORE DELETE ON s1_forum_posts BEGIN
  UPDATE s1_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s1_ops_audit_at ON s1_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s1_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s2_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s2_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s2_visit_days ON s2_days(day,uid);
--> statement-breakpoint
CREATE TABLE s2_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s2_owner_auth_audit_time ON s2_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s2_forum_thread ON s2_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s2_forum_author ON s2_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s2_forum_recent ON s2_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s2_forum_nick_history ON s2_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_likes(post INTEGER NOT NULL REFERENCES s2_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s2_forum_contact_recent ON s2_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s2_forum_post_history AFTER INSERT ON s2_forum_posts BEGIN
  INSERT INTO s2_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s2_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s2_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s2_forum_edit_history AFTER UPDATE OF nick ON s2_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s2_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s2_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s2_forum_promote_replies BEFORE DELETE ON s2_forum_posts BEGIN
  UPDATE s2_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s2_ops_audit_at ON s2_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s2_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s3_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s3_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s3_visit_days ON s3_days(day,uid);
--> statement-breakpoint
CREATE TABLE s3_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s3_owner_auth_audit_time ON s3_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s3_forum_thread ON s3_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s3_forum_author ON s3_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s3_forum_recent ON s3_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s3_forum_nick_history ON s3_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_likes(post INTEGER NOT NULL REFERENCES s3_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s3_forum_contact_recent ON s3_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s3_forum_post_history AFTER INSERT ON s3_forum_posts BEGIN
  INSERT INTO s3_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s3_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s3_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s3_forum_edit_history AFTER UPDATE OF nick ON s3_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s3_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s3_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s3_forum_promote_replies BEFORE DELETE ON s3_forum_posts BEGIN
  UPDATE s3_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s3_ops_audit_at ON s3_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s3_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s4_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s4_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s4_visit_days ON s4_days(day,uid);
--> statement-breakpoint
CREATE TABLE s4_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s4_owner_auth_audit_time ON s4_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s4_forum_thread ON s4_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s4_forum_author ON s4_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s4_forum_recent ON s4_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s4_forum_nick_history ON s4_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_likes(post INTEGER NOT NULL REFERENCES s4_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s4_forum_contact_recent ON s4_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s4_forum_post_history AFTER INSERT ON s4_forum_posts BEGIN
  INSERT INTO s4_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s4_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s4_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s4_forum_edit_history AFTER UPDATE OF nick ON s4_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s4_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s4_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s4_forum_promote_replies BEFORE DELETE ON s4_forum_posts BEGIN
  UPDATE s4_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s4_ops_audit_at ON s4_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s4_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s5_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s5_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s5_visit_days ON s5_days(day,uid);
--> statement-breakpoint
CREATE TABLE s5_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s5_owner_auth_audit_time ON s5_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s5_forum_thread ON s5_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s5_forum_author ON s5_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s5_forum_recent ON s5_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s5_forum_nick_history ON s5_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_likes(post INTEGER NOT NULL REFERENCES s5_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s5_forum_contact_recent ON s5_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s5_forum_post_history AFTER INSERT ON s5_forum_posts BEGIN
  INSERT INTO s5_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s5_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s5_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s5_forum_edit_history AFTER UPDATE OF nick ON s5_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s5_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s5_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s5_forum_promote_replies BEFORE DELETE ON s5_forum_posts BEGIN
  UPDATE s5_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s5_ops_audit_at ON s5_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s5_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s6_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s6_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s6_visit_days ON s6_days(day,uid);
--> statement-breakpoint
CREATE TABLE s6_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s6_owner_auth_audit_time ON s6_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s6_forum_thread ON s6_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s6_forum_author ON s6_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s6_forum_recent ON s6_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s6_forum_nick_history ON s6_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_likes(post INTEGER NOT NULL REFERENCES s6_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s6_forum_contact_recent ON s6_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s6_forum_post_history AFTER INSERT ON s6_forum_posts BEGIN
  INSERT INTO s6_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s6_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s6_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s6_forum_edit_history AFTER UPDATE OF nick ON s6_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s6_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s6_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s6_forum_promote_replies BEFORE DELETE ON s6_forum_posts BEGIN
  UPDATE s6_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s6_ops_audit_at ON s6_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s6_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s7_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s7_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s7_visit_days ON s7_days(day,uid);
--> statement-breakpoint
CREATE TABLE s7_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s7_owner_auth_audit_time ON s7_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s7_forum_thread ON s7_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s7_forum_author ON s7_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s7_forum_recent ON s7_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s7_forum_nick_history ON s7_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_likes(post INTEGER NOT NULL REFERENCES s7_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s7_forum_contact_recent ON s7_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s7_forum_post_history AFTER INSERT ON s7_forum_posts BEGIN
  INSERT INTO s7_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s7_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s7_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s7_forum_edit_history AFTER UPDATE OF nick ON s7_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s7_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s7_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s7_forum_promote_replies BEFORE DELETE ON s7_forum_posts BEGIN
  UPDATE s7_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s7_ops_audit_at ON s7_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s7_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s8_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s8_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s8_visit_days ON s8_days(day,uid);
--> statement-breakpoint
CREATE TABLE s8_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s8_owner_auth_audit_time ON s8_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s8_forum_thread ON s8_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s8_forum_author ON s8_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s8_forum_recent ON s8_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s8_forum_nick_history ON s8_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_likes(post INTEGER NOT NULL REFERENCES s8_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s8_forum_contact_recent ON s8_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s8_forum_post_history AFTER INSERT ON s8_forum_posts BEGIN
  INSERT INTO s8_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s8_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s8_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s8_forum_edit_history AFTER UPDATE OF nick ON s8_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s8_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s8_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s8_forum_promote_replies BEFORE DELETE ON s8_forum_posts BEGIN
  UPDATE s8_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s8_ops_audit_at ON s8_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s8_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s9_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s9_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s9_visit_days ON s9_days(day,uid);
--> statement-breakpoint
CREATE TABLE s9_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s9_owner_auth_audit_time ON s9_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s9_forum_thread ON s9_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s9_forum_author ON s9_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s9_forum_recent ON s9_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s9_forum_nick_history ON s9_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_likes(post INTEGER NOT NULL REFERENCES s9_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s9_forum_contact_recent ON s9_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s9_forum_post_history AFTER INSERT ON s9_forum_posts BEGIN
  INSERT INTO s9_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s9_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s9_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s9_forum_edit_history AFTER UPDATE OF nick ON s9_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s9_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s9_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s9_forum_promote_replies BEFORE DELETE ON s9_forum_posts BEGIN
  UPDATE s9_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s9_ops_audit_at ON s9_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s9_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s10_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s10_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s10_visit_days ON s10_days(day,uid);
--> statement-breakpoint
CREATE TABLE s10_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s10_owner_auth_audit_time ON s10_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s10_forum_thread ON s10_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s10_forum_author ON s10_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s10_forum_recent ON s10_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s10_forum_nick_history ON s10_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_likes(post INTEGER NOT NULL REFERENCES s10_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s10_forum_contact_recent ON s10_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s10_forum_post_history AFTER INSERT ON s10_forum_posts BEGIN
  INSERT INTO s10_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s10_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s10_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s10_forum_edit_history AFTER UPDATE OF nick ON s10_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s10_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s10_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s10_forum_promote_replies BEFORE DELETE ON s10_forum_posts BEGIN
  UPDATE s10_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s10_ops_audit_at ON s10_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s10_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s11_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s11_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s11_visit_days ON s11_days(day,uid);
--> statement-breakpoint
CREATE TABLE s11_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s11_owner_auth_audit_time ON s11_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s11_forum_thread ON s11_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s11_forum_author ON s11_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s11_forum_recent ON s11_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s11_forum_nick_history ON s11_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_likes(post INTEGER NOT NULL REFERENCES s11_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s11_forum_contact_recent ON s11_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s11_forum_post_history AFTER INSERT ON s11_forum_posts BEGIN
  INSERT INTO s11_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s11_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s11_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s11_forum_edit_history AFTER UPDATE OF nick ON s11_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s11_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s11_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s11_forum_promote_replies BEFORE DELETE ON s11_forum_posts BEGIN
  UPDATE s11_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s11_ops_audit_at ON s11_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s11_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s12_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s12_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s12_visit_days ON s12_days(day,uid);
--> statement-breakpoint
CREATE TABLE s12_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s12_owner_auth_audit_time ON s12_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s12_forum_thread ON s12_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s12_forum_author ON s12_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s12_forum_recent ON s12_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s12_forum_nick_history ON s12_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_likes(post INTEGER NOT NULL REFERENCES s12_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s12_forum_contact_recent ON s12_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s12_forum_post_history AFTER INSERT ON s12_forum_posts BEGIN
  INSERT INTO s12_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s12_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s12_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s12_forum_edit_history AFTER UPDATE OF nick ON s12_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s12_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s12_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s12_forum_promote_replies BEFORE DELETE ON s12_forum_posts BEGIN
  UPDATE s12_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s12_ops_audit_at ON s12_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s12_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s13_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s13_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s13_visit_days ON s13_days(day,uid);
--> statement-breakpoint
CREATE TABLE s13_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s13_owner_auth_audit_time ON s13_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s13_forum_thread ON s13_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s13_forum_author ON s13_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s13_forum_recent ON s13_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s13_forum_nick_history ON s13_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_likes(post INTEGER NOT NULL REFERENCES s13_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s13_forum_contact_recent ON s13_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s13_forum_post_history AFTER INSERT ON s13_forum_posts BEGIN
  INSERT INTO s13_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s13_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s13_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s13_forum_edit_history AFTER UPDATE OF nick ON s13_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s13_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s13_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s13_forum_promote_replies BEFORE DELETE ON s13_forum_posts BEGIN
  UPDATE s13_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s13_ops_audit_at ON s13_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s13_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s14_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s14_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s14_visit_days ON s14_days(day,uid);
--> statement-breakpoint
CREATE TABLE s14_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s14_owner_auth_audit_time ON s14_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s14_forum_thread ON s14_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s14_forum_author ON s14_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s14_forum_recent ON s14_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s14_forum_nick_history ON s14_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_likes(post INTEGER NOT NULL REFERENCES s14_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s14_forum_contact_recent ON s14_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s14_forum_post_history AFTER INSERT ON s14_forum_posts BEGIN
  INSERT INTO s14_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s14_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s14_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s14_forum_edit_history AFTER UPDATE OF nick ON s14_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s14_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s14_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s14_forum_promote_replies BEFORE DELETE ON s14_forum_posts BEGIN
  UPDATE s14_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s14_ops_audit_at ON s14_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s14_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s15_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s15_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s15_visit_days ON s15_days(day,uid);
--> statement-breakpoint
CREATE TABLE s15_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s15_owner_auth_audit_time ON s15_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s15_forum_thread ON s15_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s15_forum_author ON s15_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s15_forum_recent ON s15_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s15_forum_nick_history ON s15_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_likes(post INTEGER NOT NULL REFERENCES s15_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s15_forum_contact_recent ON s15_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s15_forum_post_history AFTER INSERT ON s15_forum_posts BEGIN
  INSERT INTO s15_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s15_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s15_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s15_forum_edit_history AFTER UPDATE OF nick ON s15_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s15_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s15_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s15_forum_promote_replies BEFORE DELETE ON s15_forum_posts BEGIN
  UPDATE s15_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s15_ops_audit_at ON s15_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s15_ops_init(name TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE s16_visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
--> statement-breakpoint
CREATE TABLE s16_days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
--> statement-breakpoint
CREATE INDEX s16_visit_days ON s16_days(day,uid);
--> statement-breakpoint
CREATE TABLE s16_ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_owner_auth_audit (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL,
 detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s16_owner_auth_audit_time ON s16_owner_auth_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_people(uid TEXT PRIMARY KEY,consent INTEGER NOT NULL DEFAULT 0,until_ms INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,parent INTEGER,body TEXT NOT NULL,nick TEXT NOT NULL,lang TEXT NOT NULL,days INTEGER,image TEXT,created INTEGER NOT NULL,edited INTEGER,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s16_forum_thread ON s16_forum_posts(parent,id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s16_forum_author ON s16_forum_posts(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_events(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,created INTEGER NOT NULL,signature TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s16_forum_recent ON s16_forum_events(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_nicks(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,nick TEXT NOT NULL,created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s16_forum_nick_history ON s16_forum_nicks(uid,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_likes(post INTEGER NOT NULL REFERENCES s16_forum_posts(id) ON DELETE CASCADE,uid TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_blocks(uid TEXT NOT NULL,other TEXT NOT NULL,PRIMARY KEY(uid,other));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,post INTEGER NOT NULL,uid TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '',UNIQUE(post,uid));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_contacts(id INTEGER PRIMARY KEY AUTOINCREMENT,uid TEXT NOT NULL,type TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER,note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s16_forum_contact_recent ON s16_forum_contacts(uid,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_words(id INTEGER PRIMARY KEY AUTOINCREMENT,lang TEXT NOT NULL,term TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,UNIQUE(lang,term));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_forum_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s16_forum_post_history AFTER INSERT ON s16_forum_posts BEGIN
  INSERT INTO s16_forum_events(uid,created,signature) VALUES(NEW.uid,NEW.created,NEW.signature);
  INSERT INTO s16_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.created WHERE COALESCE((SELECT nick FROM s16_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s16_forum_edit_history AFTER UPDATE OF nick ON s16_forum_posts WHEN OLD.nick<>NEW.nick BEGIN
  INSERT INTO s16_forum_nicks(uid,nick,created)
    SELECT NEW.uid,NEW.nick,NEW.edited WHERE COALESCE((SELECT nick FROM s16_forum_nicks WHERE uid=NEW.uid ORDER BY id DESC LIMIT 1),char(0))<>NEW.nick;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS s16_forum_promote_replies BEFORE DELETE ON s16_forum_posts BEGIN
  UPDATE s16_forum_posts SET parent=OLD.parent WHERE parent=OLD.id;
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_ops_items(section TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,PRIMARY KEY(section,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL,size INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_ops_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,op TEXT NOT NULL,section TEXT NOT NULL,target TEXT NOT NULL,previous TEXT,after TEXT);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS s16_ops_audit_at ON s16_ops_audit(at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_ops_device(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS s16_ops_init(name TEXT PRIMARY KEY);
