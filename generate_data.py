import csv
import os
import json
import pandas as pd
from datetime import datetime

def parse_date(date_str):
    for fmt in ('%d/%m/%Y', '%Y/%m/%d', '%Y-%m-%d'):
        try:
            dt = datetime.strptime(date_str, fmt)
            return dt.strftime('%Y-%m-%d'), dt.year
        except ValueError:
            continue
    return None, None

def process_data():
    archive_path = 'fire_archive_province.csv'
    recent_path = 'recent_fire_pts.csv'
    output_js_path = 'data.js'
    
    print("Loading fire datasets...")
    rows = []
    
    # Read archive CSV (has adm1_name, adm2_name columns directly)
    if os.path.exists(archive_path):
        with open(archive_path, 'r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for r in reader:
                rows.append({
                    'latitude': float(r['latitude']),
                    'longitude': float(r['longitude']),
                    'acq_date': r['acq_date'],
                    'brightness': float(r['brightness']) if r['brightness'] else 0.0,
                    'bright_t31': float(r['bright_t31']) if r['bright_t31'] else 0.0,
                    'frp': float(r['frp']) if r['frp'] else 0.0,
                    'confidence': r['confidence'].lower().strip() if r['confidence'] else 'h',
                    'scan': float(r['scan']) if r['scan'] else 0.0,
                    'province': r.get('adm1_name', '').strip() if r.get('adm1_name') else 'Unknown',
                    'district': r.get('adm2_name', '').strip() if r.get('adm2_name') else 'Other/Border'
                })
    
    # Read recent CSV
    if os.path.exists(recent_path):
        with open(recent_path, 'r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for r in reader:
                rows.append({
                    'latitude': float(r['latitude']),
                    'longitude': float(r['longitude']),
                    'acq_date': r['acq_date'],
                    'brightness': float(r['brightness']) if r['brightness'] else 0.0,
                    'bright_t31': float(r['bright_t31']) if r['bright_t31'] else 0.0,
                    'frp': float(r['frp']) if r['frp'] else 0.0,
                    'confidence': r['confidence'].lower().strip() if r['confidence'] else 'n',
                    'scan': float(r['scan']) if r['scan'] else 0.0,
                    'province': r.get('adm1_name', '').strip() if r.get('adm1_name') else 'Unknown',
                    'district': r.get('adm2_name', '').strip() if r.get('adm2_name') else 'Other/Border'
                })
                
    df = pd.DataFrame(rows)
    print(f"Total raw fires loaded: {len(df)}")
    
    # Clean province names
    province_map = {
        'Sindh': 'Sindh',
        'Sind': 'Sindh',
        'Khyber Pakhtunkhwa': 'Khyber Pakhtunkhwa',
        'K.P.': 'Khyber Pakhtunkhwa',
        'Balochistan': 'Balochistan',
        'Baluchistan': 'Balochistan',
        'Punjab': 'Punjab',
        'Azad Kashmir': 'Azad Kashmir',
        'Islamabad': 'Islamabad (FCT)',
        'F.C.T.': 'Islamabad (FCT)',
        'Gilgit-Baltistan': 'Gilgit-Baltistan',
        'Northern Areas': 'Gilgit-Baltistan'
    }
    
    combined_data = []
    print("Processing rows...")
    for _, row in df.iterrows():
        lat = float(row['latitude'])
        lon = float(row['longitude'])
        date_str, year = parse_date(row['acq_date'])
        if not date_str:
            continue
            
        brightness = float(row['brightness'])
        bright_t31 = float(row['bright_t31'])
        frp = float(row['frp'])
        confidence = row['confidence']
        scan = float(row['scan'])
        province = province_map.get(row['province'], row['province'])
        district = row['district'] if row['district'] else 'Other/Border'
        
        combined_data.append([
            lat, lon, date_str, brightness, bright_t31, frp, confidence, scan, province, district
        ])
        
    # Sort chronologically
    combined_data.sort(key=lambda x: x[2])
    
    print(f"Writing {len(combined_data)} rows to {output_js_path}...")
    with open(output_js_path, 'w', encoding='utf-8') as f:
        f.write("// Pakistan Fire Data compiled with geospatial district attributions\n")
        f.write("// Format: [lat, lon, date, brightness, bright_t31, frp, confidence, scan, province, district]\n")
        f.write("window.FIRE_DATA_KEYS = " + json.dumps(["lat", "lon", "date", "brightness", "bright_t31", "frp", "confidence", "scan", "province", "district"]) + ";\n")
        f.write("window.FIRE_DATA = ")
        json.dump(combined_data, f)
        f.write(";\n")
        
    print("Done! Data compilation complete.")

if __name__ == '__main__':
    process_data()
