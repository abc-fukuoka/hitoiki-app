CREATE TABLE visitors(id TEXT PRIMARY KEY,first INTEGER NOT NULL,last INTEGER NOT NULL,country TEXT NOT NULL,lang TEXT NOT NULL,os TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free');
CREATE TABLE days(uid TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(uid,day));
CREATE INDEX visit_days ON days(day,uid);
CREATE TABLE ad_hits(id TEXT NOT NULL,kind TEXT NOT NULL,country TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(id,kind,country,day));
CREATE TABLE board_principals(uid TEXT PRIMARY KEY, principal TEXT NOT NULL);
CREATE INDEX board_principals_match ON board_principals(principal,uid);
