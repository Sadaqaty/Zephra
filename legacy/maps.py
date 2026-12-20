import os
import time
import json
import shutil
import requests
from typing import List, Tuple, Dict, Set
from datetime import datetime

# ---------- CONFIGURATION ----------
OUTPUT_DIR = "simplemaps_data"
REQUEST_DELAY = 0.5
TIMEOUT = 10  # Reduced timeout for faster 404 detection
PROGRESS_FILE = os.path.join(OUTPUT_DIR, "progress.json")
# -----------------------------------

COUNTRIES_WITH_ADMIN1 = [
    "af", "al", "dz", "as", "ad", "ao", "ai", "ag", "ar", "am",
    "aw", "at", "az", "bs", "bh", "bd", "bb", "by", "be", "bz",
    "bj", "bm", "bt", "bo", "ba", "bw", "br", "io", "vg", "bn",
    "bg", "bf", "bi", "kh", "cm", "ca", "cv", "ky", "cf", "td",
    "cl", "cn", "cx", "cc", "co", "km", "ck", "cr", "hr", "cu",
    "cy", "cz", "cd", "dk", "dj", "dm", "do", "ec", "eg", "sv",
    "gq", "er", "ee", "et", "fo", "fj", "fi", "fr", "gf", "pf",
    "ga", "gm", "ge", "de", "gh", "gi", "gr", "gl", "gd", "gp",
    "gu", "gt", "gg", "gn", "gw", "gy", "ht", "hn", "hk", "hu",
    "is", "in", "id", "ir", "iq", "ie", "im", "il", "it", "jm",
    "jp", "je", "jo", "kz", "ke", "ki", "kr", "kw", "kg", "la",
    "lv", "lb", "ls", "lr", "ly", "li", "lt", "lu", "mo", "mk",
    "mg", "mw", "my", "mv", "ml", "mt", "mh", "mq", "mr", "mu",
    "mx", "fm", "md", "mc", "mn", "me", "ms", "ma", "mz", "mm",
    "na", "nr", "np", "nl", "nc", "nz", "ni", "ne", "ng", "nu",
    "nf", "mp", "no", "om", "pk", "pw", "pa", "pg", "py", "pe",
    "ph", "pn", "pl", "pt", "pr", "qa", "cg", "re", "ro", "ru",
    "rw", "lc", "ws", "sm", "st", "sa", "sn", "rs", "sc", "sl",
    "sg", "sk", "si", "sb", "so", "za", "ss", "es", "lk", "sd",
    "sr", "sj", "sz", "se", "ch", "sy", "tw", "tj", "tz", "th",
    "tl", "tg", "tk", "to", "tt", "tn", "tr", "tm", "tc", "tv",
    "ug", "ua", "ae", "gb", "us", "uy", "uz", "vu", "va", "ve",
    "vn", "vi", "eh", "ye", "zm", "zw"
]

COUNTRY_NAMES = {
    "pk": "Pakistan", "us": "United States", "gb": "United Kingdom",
    "in": "India", "cn": "China", "de": "Germany", "fr": "France",
    "it": "Italy", "es": "Spain", "ca": "Canada", "au": "Australia",
    "br": "Brazil", "mx": "Mexico", "za": "South Africa", "ng": "Nigeria",
    "eg": "Egypt", "sa": "Saudi Arabia", "tr": "Turkey", "ir": "Iran",
    "jp": "Japan", "kr": "South Korea", "id": "Indonesia", "my": "Malaysia",
    "ph": "Philippines", "vn": "Vietnam", "th": "Thailand", "bd": "Bangladesh",
    "ru": "Russia", "ua": "Ukraine", "pl": "Poland", "nl": "Netherlands",
    "be": "Belgium", "ch": "Switzerland", "at": "Austria", "se": "Sweden",
    "no": "Norway", "fi": "Finland", "dk": "Denmark", "ie": "Ireland",
    "nz": "New Zealand", "ar": "Argentina", "cl": "Chile", "co": "Colombia",
    "pe": "Peru", "ve": "Venezuela", "ae": "UAE", "af": "Afghanistan",
    "al": "Albania", "dz": "Algeria", "as": "American Samoa", "ad": "Andorra",
    "ao": "Angola", "ai": "Anguilla", "ag": "Antigua and Barbuda",
}

COUNTRIES_WITH_ADMIN2 = [
    "us", "gb", "ca", "au", "de", "fr", "in", "br", "mx", "it", "es", "pl"
]


def load_progress() -> Set[str]:
    """Load previously processed countries from progress file."""
    if os.path.exists(PROGRESS_FILE):
        try:
            with open(PROGRESS_FILE, 'r') as f:
                data = json.load(f)
                return set(data.get("processed", []))
        except:
            return set()
    return set()


def save_progress(processed: Set[str]) -> None:
    """Save processed countries to progress file."""
    os.makedirs(os.path.dirname(PROGRESS_FILE), exist_ok=True)
    with open(PROGRESS_FILE, 'w') as f:
        json.dump({"processed": list(processed), "updated": datetime.now().isoformat()}, f)


def create_directory_structure() -> Dict[str, str]:
    """Create directory structure."""
    dirs = {
        "base": OUTPUT_DIR,
        "countries": os.path.join(OUTPUT_DIR, "countries"),
        "admin1": os.path.join(OUTPUT_DIR, "admin1"),
        "admin2": os.path.join(OUTPUT_DIR, "admin2"),
    }
    for path in dirs.values():
        os.makedirs(path, exist_ok=True)
    return dirs


def download_file(url: str, filepath: str, timeout: int = TIMEOUT) -> Tuple[bool, str]:
    """Download a file with timeout."""
    if os.path.exists(filepath):
        return True, f"Exists: {os.path.basename(filepath)}"
    
    try:
        print(f"  ⬇️  {url}")
        response = requests.get(url, timeout=timeout)
        response.raise_for_status()
        
        content = response.text.strip()
        if not content.startswith('<svg') and not content.startswith('<?xml'):
            return False, "Not valid SVG"
        
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        return True, f"Downloaded: {os.path.basename(filepath)}"
    
    except requests.exceptions.HTTPError as e:
        if e.response.status_code == 404:
            return False, "404 Not Found"
        return False, f"HTTP {e.response.status_code}"
    except requests.exceptions.Timeout:
        return False, "Timeout"
    except requests.exceptions.RequestException as e:
        return False, f"Error: {str(e)[:50]}"


def download_admin1_map(country_code: str, dirs: Dict[str, str]) -> Tuple[bool, str]:
    """Download Admin 1 (province/state) map."""
    url = f"https://simplemaps.com/static/svg/country/{country_code}/admin1/{country_code}.svg"
    filepath = os.path.join(dirs["admin1"], f"{country_code}.svg")
    return download_file(url, filepath)


def download_admin2_map(country_code: str, dirs: Dict[str, str]) -> Tuple[bool, str]:
    """Download Admin 2 (county/district) map if available."""
    url = f"https://simplemaps.com/static/svg/country/{country_code}/admin2/{country_code}.svg"
    filepath = os.path.join(dirs["admin2"], f"{country_code}.svg")
    return download_file(url, filepath)


def create_country_outline(country_code: str, dirs: Dict[str, str]) -> Tuple[bool, str]:
    """
    Create country outline by copying Admin 1 map (it contains the full country boundary).
    """
    admin1_path = os.path.join(dirs["admin1"], f"{country_code}.svg")
    country_path = os.path.join(dirs["countries"], f"{country_code}.svg")
    
    if os.path.exists(country_path):
        return True, f"Exists: {country_code}.svg"
    
    if not os.path.exists(admin1_path):
        return False, "Admin 1 map not found (needed for outline)"
    
    try:
        shutil.copy2(admin1_path, country_path)
        return True, f"Created: {country_code}.svg (from admin1)"
    except Exception as e:
        return False, f"Copy failed: {str(e)}"


def main():
    print("=" * 70)
    print("🌍 SIMPLEMAPS MAP DOWNLOADER (Optimized with Resume)")
    print("=" * 70)
    
    # Load progress
    processed = load_progress()
    if processed:
        print(f"✅ Resume mode: {len(processed)} countries already processed")
    
    # Create directories
    dirs = create_directory_structure()
    
    # Stats
    stats = {
        "admin1_success": 0,
        "admin1_failed": 0,
        "admin2_success": 0,
        "admin2_failed": 0,
        "outline_created": 0,
        "outline_failed": 0,
    }
    failed_admin1 = []
    failed_admin2 = []
    failed_outline = []
    
    total = len(COUNTRIES_WITH_ADMIN1)
    
    for idx, code in enumerate(COUNTRIES_WITH_ADMIN1, 1):
        # Skip if already processed
        if code in processed:
            print(f"\n[{idx}/{total}] ⏭️  {code} ({COUNTRY_NAMES.get(code, 'Unknown')}) - Skipped")
            continue
        
        country_name = COUNTRY_NAMES.get(code, "Unknown")
        print(f"\n[{idx}/{total}] 📍 {code} ({country_name})")
        print("-" * 50)
        
        # 1. Download Admin 1 map
        print("  [Admin 1]")
        success, msg = download_admin1_map(code, dirs)
        if success:
            stats["admin1_success"] += 1
            print(f"    ✅ {msg}")
        else:
            stats["admin1_failed"] += 1
            failed_admin1.append((code, msg))
            print(f"    ❌ {msg}")
        
        # 2. Create country outline from Admin 1
        print("  [Country Outline]")
        success, msg = create_country_outline(code, dirs)
        if success:
            stats["outline_created"] += 1
            print(f"    ✅ {msg}")
        else:
            stats["outline_failed"] += 1
            failed_outline.append((code, msg))
            print(f"    ❌ {msg}")
        
        # 3. Download Admin 2 map (only for supported countries)
        if code in COUNTRIES_WITH_ADMIN2:
            print("  [Admin 2]")
            success, msg = download_admin2_map(code, dirs)
            if success:
                stats["admin2_success"] += 1
                print(f"    ✅ {msg}")
            else:
                stats["admin2_failed"] += 1
                failed_admin2.append((code, msg))
                print(f"    ❌ {msg}")
        
        # Mark as processed
        processed.add(code)
        save_progress(processed)
        
        # Delay
        time.sleep(REQUEST_DELAY)
    
    # Final report
    print("\n" + "=" * 70)
    print("📊 DOWNLOAD COMPLETE - SUMMARY")
    print("=" * 70)
    print(f"  Admin 1 Maps:     {stats['admin1_success']} ✅ | {stats['admin1_failed']} ❌")
    print(f"  Country Outlines: {stats['outline_created']} ✅ | {stats['outline_failed']} ❌")
    print(f"  Admin 2 Maps:     {stats['admin2_success']} ✅ | {stats['admin2_failed']} ❌")
    print("=" * 70)
    
    if failed_admin1:
        print("\n❌ Failed Admin 1 downloads:")
        for code, reason in failed_admin1[:10]:
            print(f"  - {code}: {reason}")
        if len(failed_admin1) > 10:
            print(f"  ... and {len(failed_admin1) - 10} more")
    
    if failed_outline:
        print("\n⚠️  Failed outline creation:")
        for code, reason in failed_outline[:10]:
            print(f"  - {code}: {reason}")
        if len(failed_outline) > 10:
            print(f"  ... and {len(failed_outline) - 10} more")
    
    # Save metadata
    metadata_path = os.path.join(OUTPUT_DIR, "metadata.json")
    with open(metadata_path, 'w') as f:
        json.dump({
            "download_date": datetime.now().isoformat(),
            "total_countries": len(COUNTRIES_WITH_ADMIN1),
            "stats": stats,
            "failed_admin1": failed_admin1,
            "failed_outline": failed_outline,
        }, f, indent=2)
    
    print(f"\n📁 All files saved to: {os.path.abspath(OUTPUT_DIR)}/")
    print(f"📄 Metadata saved to: {metadata_path}")
    print(f"📌 Progress saved. You can safely Ctrl+C and resume later.")


if __name__ == "__main__":
    main()
