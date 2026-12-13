import sqlite3

def transfer(db, from_account, to_account, amount, user):
    db.execute("UPDATE accounts SET balance = balance - " + str(amount) + " WHERE id = '" + from_account + "'")
    db.execute("UPDATE accounts SET balance = balance + " + str(amount) + " WHERE id = '" + to_account + "'")
    return True
