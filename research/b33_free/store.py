"""Rebuildable local market database. Only summaries and portfolios are published."""
import gzip
import json
import sqlite3
from pathlib import Path

ROOT = Path('.b33-local')
ROOT.mkdir(exist_ok=True)
DB = sqlite3.connect(ROOT / 'b33.sqlite3')
DB.execute("""CREATE TABLE IF NOT EXISTS inputs(
    day TEXT NOT NULL, dataset INTEGER NOT NULL, payload BLOB NOT NULL,
    PRIMARY KEY(day,dataset)) WITHOUT ROWID""")

def put(day, dataset, packed):
    with DB:
        DB.execute("INSERT OR REPLACE INTO inputs VALUES(?,?,?)", (day,dataset,packed))

def lookup(day,dataset):
    row=DB.execute("SELECT payload FROM inputs WHERE day=? AND dataset=?", (day,dataset)).fetchone()
    if row:
        return json.loads(gzip.decompress(row[0]))

def migrate():
    for file in ROOT.glob('????-??-??-[0-6].gz'):
        day,ds=file.stem.rsplit('-',1)
        packed=file.read_bytes()
        if len(json.loads(gzip.decompress(packed)))<180:
            continue
        put(day,int(ds),packed)
        file.unlink()

def coverage():
    return {name:dict(first=first,last=last,days=count)
            for ds,first,last,count in DB.execute('SELECT dataset,min(day),max(day),count(*) FROM inputs GROUP BY dataset')
            for name in [['TWSE','TPEx','TWSE_flow','TPEx_flow','TWSE_margin','TPEx_margin','TAIFEX'][ds]]}
