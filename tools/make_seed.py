#!/usr/bin/env python3
"""Deterministic generator for HAYAT AI demo seed data.

Everything produced here is clearly labelled demo data: invented reports placed
near real Cairo district centres. No municipal record is represented.
"""
import json, math, random, hashlib
from datetime import datetime, timedelta, timezone

random.seed(20261221)
NOW = datetime(2026, 12, 21, 15, 0, tzinfo=timezone.utc)

DISTRICTS = [
    ("downtown", "Downtown", "وسط البلد", 30.0444, 31.2357, 18000),
    ("zamalek", "Zamalek", "الزمالك", 30.0606, 31.2197, 9000),
    ("dokki", "Dokki", "الدقي", 30.0380, 31.2118, 22000),
    ("mohandessin", "Mohandessin", "المهندسين", 30.0561, 31.2003, 16000),
    ("agouza", "Agouza", "العجوزة", 30.0477, 31.2090, 20000),
    ("giza", "Giza", "الجيزة", 30.0131, 31.2089, 24000),
    ("faisal", "Faisal", "فيصل", 30.0110, 31.1870, 26000),
    ("maadi", "Maadi", "المعادي", 29.9602, 31.2569, 12000),
    ("nasr_city", "Nasr City", "مدينة نصر", 30.0511, 31.3656, 15000),
    ("heliopolis", "Heliopolis", "مصر الجديدة", 30.0911, 31.3342, 13000),
    ("shubra", "Shubra", "شبرا", 30.1076, 31.2450, 30000),
    ("new_cairo", "New Cairo", "القاهرة الجديدة", 30.0300, 31.4700, 6000),
    ("october", "6th of October", "٦ أكتوبر", 29.9285, 30.9188, 5000),
    ("helwan", "Helwan", "حلوان", 29.8414, 31.3008, 11000),
    ("abbassia", "Abbassia", "العباسية", 30.0700, 31.2800, 21000),
    ("mokattam", "Mokattam", "المقطم", 30.0100, 31.2900, 10000),
    ("manial", "Manial", "المنيل", 30.0200, 31.2300, 14000),
    ("sayeda_zeinab", "Sayeda Zeinab", "السيدة زينب", 30.0300, 31.2400, 19000),
    ("rod_el_farag", "Rod El Farag", "روض الفرج", 30.0800, 31.2400, 23000),
    ("ain_shams", "Ain Shams", "عين شمس", 30.1200, 31.3200, 25000),
]

CATEGORIES = ["road_damage", "waste", "water_leakage", "lighting", "accessibility"]

DESC = {
    "road_damage": [
        ("حفرة عميقة في منتصف الطريق بعد الإشارة، بتسبب تعطيل للعربيات في وقت الذروة والعجل بيدخل فيها.",
         "A deep pothole in the middle of the road past the traffic light. Cars swerve around it at rush hour and wheels drop into it."),
        ("الأسفلت متشقق وطالع منه حجارة في نهاية الشارع، والمشكلة بتزيد بعد كل مطر.",
         "The asphalt is cracked with loose stones at the end of the street. It gets worse after every rain."),
        ("الرصيف اللي جنب المدرسة واطي والطريق تحته فاضي، أي عربية تقيلة بتكسر الطبقة تاني.",
         "The road surface next to the school has sunk; heavy vehicles keep breaking the layer open again."),
    ],
    "waste": [
        ("القمامة متراكمة على ناصية الشارع من أكتر من أسبوع، والريحة قوية والمكان بقى بيجذب القطط والذباب.",
         "Waste has been piling up on the street corner for over a week. The smell is strong and it is attracting cats and flies."),
        ("صندوق الزبالة ممتلئ وبيصب على الأرض، والمكان بيتحول لمقلب صغير كل يومين.",
         "The bin is full and overflowing onto the pavement; it turns into a small dump every couple of days."),
        ("مخلفات بناء ملقاة على جانب الطريق من غير أي تغطية، والرمل بيتطاير على العربيات.",
         "Construction debris dumped at the roadside with no cover; sand blows onto passing cars."),
    ],
    "water_leakage": [
        ("ماسورة مكسورة تحت الرصيف والمياه بتسيل على الطريق بشكل مستمر من يومين، والشارع بقى زحلقة.",
         "A broken pipe under the pavement has been leaking steadily onto the road for two days and the street is now slippery."),
        ("تسريب مياه كبير من تحت الأرض بيغرق نص الشارع، والمياه واصلة لمدخل الجراج.",
         "A large underground leak is flooding half the street and the water is reaching the garage entrance."),
        ("مياه بتطلع من البلاعات في الشارع الرئيسي، والضغط عالي لدرجة إن الأسفلت بقى غرقان.",
         "Water is coming up from the drains on the main street; the pressure is high enough to flood the asphalt."),
    ],
    "lighting": [
        ("عمود الإنارة مطفأ من أسبوعين والشارع كله ضلمة بالليل، والنسوان مش قادرة تمشي فيه لوحدها.",
         "The street light has been out for two weeks and the whole street is dark at night; residents avoid walking it alone."),
        ("تلات أعمدة نور في نفس الشارع مش شغالة، والكابل ظاهر من العمود ومكشوف.",
         "Three lamps on the same street are out and an exposed cable is hanging from the pole."),
        ("نور العمود بيقطع ويشتغل طول الليل وبيصدر صوت طقطقة، فيه خطر من الكابل.",
         "The lamp flickers all night with a crackling sound; the cable looks unsafe."),
    ],
    "accessibility": [
        ("الرصيف مكسور وواطي في مكان عبور المشاة، وعربية الكرسي المتحرك مش قادرة تعدي خالص.",
         "The pavement is broken and dropped at the pedestrian crossing; a wheelchair cannot get through at all."),
        ("مفيش منحدر عند مدخل المحطة، والسلم عالي والدرج مش آمن لكبار السن.",
         "There is no ramp at the station entrance; the step is high and the stairs are unsafe for older people."),
        ("أعمدة وأكشاك واخدة الرصيف كله، والمشاة بينزلوا على الطريق لأن مفيش مساحة للعبور.",
         "Poles and kiosks take up the whole pavement, so pedestrians step into the road to pass."),
    ],
}

TEAMS = {
    "road_damage": ["Roads crew 3", "Roads crew 7", "Paving unit B"],
    "waste": ["Sanitation Unit B", "Sanitation Unit D", "Cleaning contractor — Zone 4"],
    "water_leakage": ["Water Authority — Zone 2", "Water emergency crew 1"],
    "lighting": ["Lighting team 1", "Lighting team 5"],
    "accessibility": ["Accessibility works", "Pavement unit A"],
}

STATUS_PLAN = (
    ["resolved"] * 34 + ["in_progress"] * 12 + ["assigned"] * 9 +
    ["under_review"] * 14 + ["submitted"] * 7 + ["rejected"] * 4
)

NAMES_ANON = [True] * 62 + [False] * 20


def jitter(lat, lng, meters):
    dlat = meters / 111320.0
    dlng = meters / (111320.0 * math.cos(math.radians(lat)))
    return lat + random.uniform(-dlat, dlat), lng + random.uniform(-dlng, dlng)


def iso(dt):
    # nothing in a demo dataset may sit in the future
    if dt > NOW:
        dt = NOW
    return dt.replace(microsecond=0).isoformat().replace("+00:00", "Z")


def build():
    plan = STATUS_PLAN[:]
    random.shuffle(plan)
    reports, rid = [], 1000
    used = []
    for i, status in enumerate(plan):
        cat = random.choice(CATEGORIES)
        d = random.choice(DISTRICTS)
        lat, lng = jitter(d[3], d[4], random.uniform(150, 900))
        age_days = random.randint(1, 118)
        created = NOW - timedelta(days=age_days, hours=random.randint(0, 20), minutes=random.randint(0, 59))
        ar, en = random.choice(DESC[cat])
        confidence = round(random.uniform(0.58, 0.97), 2)
        engine = random.choice(["lite", "lite", "lite", "deep"])
        corrected = random.random() < 0.12
        rid += random.randint(1, 6)
        history = [{"at": iso(created), "status": "submitted", "by": "Citizen", "note": "Report submitted."}]
        t = created
        team = random.choice(TEAMS[cat])
        if status != "submitted":
            t = created + timedelta(hours=random.randint(1, 40))
            history.append({"at": iso(t), "status": "under_review", "by": "Reviewer", "note": "Received and triaged."})
        if status in ("assigned", "in_progress", "resolved", "rejected"):
            t = t + timedelta(hours=random.randint(2, 60))
            history.append({"at": iso(t), "status": "assigned", "by": "Org admin", "note": f"Assigned to {team}."})
        if status in ("in_progress", "resolved"):
            t = t + timedelta(hours=random.randint(4, 96))
            history.append({"at": iso(t), "status": "in_progress", "by": team, "note": "Field work started."})
        resolved_at = None
        if status == "resolved":
            t = t + timedelta(hours=random.randint(3, 120))
            resolved_at = t
            history.append({"at": iso(t), "status": "resolved", "by": team, "note": "Work completed and verified on site."})
        if status == "rejected":
            t = t + timedelta(hours=random.randint(2, 30))
            history.append({"at": iso(t), "status": "rejected", "by": "Reviewer",
                            "note": random.choice([
                                "Duplicate of an existing report in the same street.",
                                "Location could not be verified on site.",
                                "Outside the platform's scope."])})
        reports.append({
            "id": f"HAY-{rid}",
            "category": cat,
            "description": {"ar": ar, "en": en},
            "lat": round(lat, 6), "lng": round(lng, 6),
            "district_id": d[0],
            "photo": f"assets/demo/{cat}-{random.randint(1, 3)}.jpg",
            "status": status,
            "created_at": iso(created),
            "updated_at": iso(t),
            "resolved_at": iso(resolved_at) if resolved_at else None,
            "ai": {"engine": engine, "confidence": confidence, "predicted": cat,
                   "corrected": corrected, "corrected_to": random.choice(CATEGORIES) if corrected else None},
            "assigned_to": team if status in ("assigned", "in_progress", "resolved") else None,
            "anonymous": random.choice(NAMES_ANON),
            "reporter": None if random.random() < 0.7 else random.choice(["Nour H.", "Omar S.", "Mariam A.", "Youssef K.", "Salma R."]),
            "confirmations": random.randint(0, 24),
            "history": history,
        })
        used.append(reports[-1])

    # near-duplicates: same problem reported by several people
    dup_seeds = [r for r in reports if r["status"] in ("under_review", "assigned", "in_progress", "resolved")][:7]
    for seed in dup_seeds:
        for k in range(random.randint(1, 3)):
            lat, lng = jitter(seed["lat"], seed["lng"], random.uniform(20, 130))
            created = datetime.fromisoformat(seed["created_at"].replace("Z", "+00:00")) + timedelta(
                hours=random.randint(2, 60))
            ar, en = seed["description"]["ar"], seed["description"]["en"]
            rid += 1
            reports.append({
                "id": f"HAY-{rid}", "category": seed["category"],
                "description": {"ar": ar, "en": en},
                "lat": round(lat, 6), "lng": round(lng, 6), "district_id": seed["district_id"],
                "photo": seed["photo"], "status": "under_review",
                "created_at": iso(created), "updated_at": iso(created), "resolved_at": None,
                "ai": {"engine": "lite", "confidence": round(random.uniform(0.6, 0.95), 2),
                       "predicted": seed["category"], "corrected": False, "corrected_to": None},
                "assigned_to": None, "anonymous": True, "reporter": None,
                "confirmations": random.randint(1, 8),
                "history": [{"at": iso(created), "status": "submitted", "by": "Citizen",
                             "note": "Report submitted."}],
                "possible_duplicate_of": seed["id"],
            })

    reports.sort(key=lambda r: r["created_at"], reverse=True)
    meta = {
        "name": "HAYAT AI",
        "tagline": "Technology That Makes Life Better.",
        "generated_at": iso(NOW),
        "notice": "DEMO DATA. Every report, name and response time below is generated sample data "
                  "placed near real Cairo district centres. Nothing here is a municipal record.",
        "version": 1,
    }
    districts = [{"id": d[0], "name_en": d[1], "name_ar": d[2], "lat": d[3], "lng": d[4],
                  "population_proxy": d[5]} for d in DISTRICTS]
    out = {"meta": meta, "districts": districts, "reports": reports}
    return out


if __name__ == "__main__":
    data = build()
    path = "/workspace/hayat-ai/data/seed.json"
    import os
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print("reports:", len(data["reports"]))
    print("bytes:", os.path.getsize(path))
    from collections import Counter
    print(Counter(r["status"] for r in data["reports"]))
    print(Counter(r["category"] for r in data["reports"]))
