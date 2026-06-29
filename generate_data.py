import csv
import os
import json
import pandas as pd
import geopandas as gpd
from shapely.geometry import Point
from datetime import datetime

def parse_date(date_str):
    for fmt in ('%d/%m/%Y', '%Y/%m/%d', '%Y-%m-%d'):
        try:
            dt = datetime.strptime(date_str, fmt)
            return dt.strftime('%Y-%m-%d'), dt.year
        except ValueError:
            continue
    return None, None

def process_data_geospatial():
    archive_path = 'fire_archive_province.csv'
    recent_path = 'recent_fire_pts.csv'
    shp_path = r"d:\Climate Change data\Pakistan map shape files\pak_admin_boundaries.shp\pak_admin2.shp"
    output_js_path = 'data.js'
    
    print("Loading fire datasets...")
    rows = []
    
    # Read archive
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
                    'csv_name': r['name'].strip() if r['name'] else 'Unknown'
                })
    
    # Read recent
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
                    'csv_name': r['name'].strip() if r['name'] else 'Unknown'
                })
                
    df_fires = pd.DataFrame(rows)
    print(f"Total raw fires loaded: {len(df_fires)}")
    
    # Create GeoDataFrame
    print("Creating fire points geometry...")
    geometry = [Point(xy) for xy in zip(df_fires['longitude'], df_fires['latitude'])]
    gdf_fires = gpd.GeoDataFrame(df_fires, geometry=geometry, crs="EPSG:4326")
    
    # Load districts shapefile
    print("Loading Pakistan districts shapefile...")
    gdf_districts = gpd.read_file(shp_path)
    
    # Align CRS just in case
    if gdf_districts.crs != gdf_fires.crs:
        print("Converting shapefile CRS to EPSG:4326...")
        gdf_districts = gdf_districts.to_crs(epsg=4326)
        
    # Spatial join
    print("Performing spatial join (fire points -> districts)...")
    # Keep only useful columns from shapefile: adm2_name (district), adm1_name (province)
    gdf_districts_subset = gdf_districts[['adm2_name', 'adm1_name', 'geometry']]
    joined = gpd.sjoin(gdf_fires, gdf_districts_subset, how='left', predicate='intersects')
    
    # Post-process columns
    combined_data = []
    print("Post-processing joined data...")
    for idx, row in joined.iterrows():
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
        
        # Determine province and district from spatial join with fallback
        province = row['adm1_name'] if pd.notna(row['adm1_name']) else row['csv_name']
        district = row['adm2_name'] if pd.notna(row['adm2_name']) else "Other/Border"
        
        # Clean province names to match standard representation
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
        province = province_map.get(province, province)
        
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
        
    print("Done! Data compilation with districts complete.")

if __name__ == '__main__':
    process_data_geospatial()
