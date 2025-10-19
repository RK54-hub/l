from flask import Flask, request, jsonify
from flask_cors import CORS
import sqlite3

app = Flask(__name__)
CORS(app)

# In-memory storage for demo (use a database for production)
locations = {}
bus_registrations = {}
active_tracking = set()

def get_db():
    conn = sqlite3.connect('bus_tracking.db')
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    c = conn.cursor()
    c.execute('''
        CREATE TABLE IF NOT EXISTS bus_entries (
            mobile TEXT PRIMARY KEY,
            name TEXT,
            lat REAL,
            lng REAL,
            busno TEXT
        )
    ''')
    conn.commit()
    conn.close()

init_db()

@app.route('/share-location', methods=['POST'])
def share_location():
    data = request.get_json()
    mobile = data.get('mobile')
    name = data.get('name')
    lat = data.get('lat')
    lng = data.get('lng')
    busno = data.get('busno', '')  # Accept bus number, optional
    # Only require mobile, name, lat, lng
    if not all([mobile, name, lat, lng]):
        return jsonify({'error': 'Missing data'}), 400
    # Save to in-memory dict
    locations[mobile] = {
        'name': name,
        'lat': lat,
        'lng': lng,
        'busno': busno
    }
    # Save to database
    conn = get_db()
    c = conn.cursor()
    c.execute('''
        INSERT OR REPLACE INTO bus_entries (mobile, name, lat, lng, busno)
        VALUES (?, ?, ?, ?, ?)
    ''', (mobile, name, lat, lng, busno))
    conn.commit()
    conn.close()
    return jsonify({'status': 'Location updated'})

@app.route('/locations', methods=['GET'])
def get_locations():
    mobile = request.args.get('mobile')
    conn = get_db()
    c = conn.cursor()
    if mobile:
        c.execute('SELECT * FROM bus_entries WHERE mobile = ?', (mobile,))
        row = c.fetchone()
        conn.close()
        if not row:
            return jsonify({'error': 'Location not found'}), 404
        loc = dict(row)
        return jsonify({'locations': [loc]})
    else:
        c.execute('SELECT * FROM bus_entries')
        rows = c.fetchall()
        conn.close()
        locs = [dict(row) for row in rows]
        return jsonify({'locations': locs})

@app.route('/register-bus', methods=['POST'])
def register_bus():
    data = request.get_json()
    mobile = data.get('mobile')
    name = data.get('name')
    busno = data.get('busno')
    if not all([mobile, name, busno]):
        return jsonify({'error': 'Missing data'}), 400
    bus_registrations[mobile] = {
        'name': name,
        'busno': busno,
        'active': True
    }
    active_tracking.add(mobile)
    return jsonify({'status': 'Bus registered successfully'})

@app.route('/stop-tracking', methods=['POST'])
def stop_tracking():
    data = request.get_json()
    mobile = data.get('mobile')
    if mobile in active_tracking:
        active_tracking.remove(mobile)
        if mobile in locations:
            del locations[mobile]
    return jsonify({'status': 'Tracking stopped'})

# Add this endpoint for mobile tracking
@app.route('/get-location', methods=['POST'])
def get_location():
    data = request.get_json()
    mobile = data.get('mobile')
    if not mobile:
        return jsonify({'error': 'Missing mobile'}), 400
    loc = locations.get(mobile)
    if not loc:
        return jsonify({'error': 'Location not found'}), 404
    return jsonify(loc)

@app.route('/')
def index():
    return 'Live Tracking Server is running. Available endpoints: /share-location, /get-location, /locations, /register-bus, /stop-tracking'

@app.errorhandler(404)
def not_found(e):
    return jsonify({'error': 'Not Found', 'message': 'The requested URL was not found on the server.'}), 404

@app.route('/view-db')
@app.route('/view-db.')
def view_db():
    conn = get_db()
    c = conn.cursor()
    c.execute('SELECT * FROM bus_entries')
    rows = c.fetchall()
    conn.close()
    return jsonify([dict(row) for row in rows])

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)