
import sqlite3

conn = sqlite3.connect("campus_placement.db")

query = """
SELECT name
FROM sqlite_master
WHERE type = 'table'
"""

tables = conn.execute(query).fetchall()

print("\nDatabase tables:")
for table in tables:
    print("-", table[0])

conn.close()
