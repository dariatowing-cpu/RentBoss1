import os, sqlite3, re, secrets
from flask import Flask, request, session, send_from_directory
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = os.getenv('SECRET_KEY') or secrets.token_bytes(32)
app.config.update(MAX_CONTENT_LENGTH=8192, SESSION_COOKIE_SAMESITE='Lax')
db = os.getenv('DATABASE', os.path.join(app.root_path,'accounts.sqlite'))
with sqlite3.connect(db) as con:
    con.execute('CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY, name TEXT, role TEXT, hash TEXT)')

@app.get('/')
@app.get('/landlord')
@app.get('/tenant')
def home():
    return send_from_directory(app.root_path,'index.html')

@app.get('/<name>.jpg')
def photo(name):
    return send_from_directory(app.root_path,name+'.jpg')

@app.post('/account/<action>')
def account(action):
    data = request.get_json()
    if not isinstance(data,dict) or not all(isinstance(v,str) for v in data.values()):
        return {'error':'Invalid details.'},400
    if action == 'logout':
        session.clear()
        return {}
    email = data.get('email','').strip().lower()
    password = data.get('password','')
    with sqlite3.connect(db) as con:
        if action == 'register':
            name = data.get('name','').strip()
            role = data.get('role')
            if not (name and role in ('Landlord','Tenant') and len(password)>=8 and re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email)):
                return {'error':'Check your name, email address and password.'},400
            try:
                con.execute('INSERT INTO users VALUES(?,?,?,?)',(email,name,role,generate_password_hash(password)))
            except sqlite3.IntegrityError:
                return {'error':'Email already registered. Please sign in.'},409
        elif action == 'login':
            row = con.execute('SELECT name,role,hash FROM users WHERE email=?',(email,)).fetchone()
            if not row or not check_password_hash(row[2],password):
                return {'error':'Incorrect email or password.'},401
            name,role = row[:2]
        else:
            return {},404
    session.clear()
    session['email'] = email
    return dict(name=name,role=role)

if __name__ == '__main__':
    app.run(host='0.0.0.0',port=8000)
