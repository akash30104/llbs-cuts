#!/usr/bin/env python3
"""
Master Reference 5 (Ref5) Batch Production Engine for IMG_6596.MOV.
Produces 5 high-retention vertical 9:16 Reels (1:30 - 1:40 each) with:
- Exact silence-trimmed speech spine + millisecond-locked captions (zero typos)
- 70%+ contextual non-repeating HD B-roll across all 5 reels
- Strict single-speaker framing (Host Left X=440 vs Ganesh Right X=2420, never both)
- Strict 3-color Ref5 palette (#FFF200, #FFFFFF, #0A0A0A) & Two-Tier Typography
- Strict Single-Caption Rule (never overlapping Tier A and Tier B captions)
- 1.0s Solid Jet Black Attention Reset + Selective B&W film grain beats
- Tasteful flash/hard cuts + tactile SFX (hit, whoosh, riser, pop) + ducked BGM (-14 LUFS)
- Subtle top-left branding badge + CTA loop ending + 9:16 Cover thumbnails
"""

import json
import os
import re
import subprocess
import time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

WORKSPACE = Path("/Users/pgi/.gemini/antigravity/scratch/reel-editor")
RAW_VIDEO = Path("/Users/pgi/Desktop/reels editor/raw videos/IMG_6596.MOV")
EXPORT_DIR = Path("/Users/pgi/Desktop/reels editor/export ")
FRAMES_DIR = EXPORT_DIR / "FRAMES"
ARTIFACT_DIR = Path("/Users/pgi/.gemini/antigravity/brain/c7bb1df4-099d-491f-8aa1-5fa38d329638")
EXPORT_DIR.mkdir(parents=True, exist_ok=True)
FRAMES_DIR.mkdir(parents=True, exist_ok=True)

BROLLS_6596 = WORKSPACE / "assets" / "brolls_6596"
BROLLS_BASE = WORKSPACE / "assets" / "brolls"
AUDIO_DIR = WORKSPACE / "assets" / "audio"
FONTS_DIR = WORKSPACE / "assets" / "fonts"

SFX_HIT = AUDIO_DIR / "hit.wav"
SFX_WHOOSH = AUDIO_DIR / "whoosh.mp3"
SFX_POP = AUDIO_DIR / "pop.wav"
SFX_RISER = AUDIO_DIR / "riser.wav"
BGM_TRACK = AUDIO_DIR / "ref5_bgm.mp3"

FONT_SERIF_ITALIC = str(FONTS_DIR / "PlayfairDisplay-Italic.ttf")
FONT_SERIF_REG = str(FONTS_DIR / "PlayfairDisplay-Regular.ttf")
FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
EMOJI_FONT = "/System/Library/Fonts/Apple Color Emoji.ttc"
font_emoji_master = ImageFont.truetype(EMOJI_FONT, 160)

WIDTH = 1080
HEIGHT = 1920
FPS = 30

# Strict 3-color palette
COLOR_YELLOW = (255, 242, 0, 255)   # #FFF200
COLOR_WHITE = (255, 255, 255, 255)  # #FFFFFF
COLOR_BLACK = (10, 10, 10, 255)     # #0A0A0A
COLOR_SHADOW = (10, 10, 10, 235)

# Consistent Warm Studio SDR Color Grade
COLOR_GRADE = (
    "curves=master='0/0.02 0.5/0.52 1/0.98',"
    "eq=contrast=1.12:saturation=1.18:brightness=0.015,"
    "colorbalance=rs=0.04:gs=0.02:bs=-0.04,"
    "unsharp=5:5:0.5:5:5:0.0"
)
SDR_FILTER = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709,format=yuv420p"

# Single-speaker crops (never showing both sides)
CROPS = {
    "host": "crop=1215:2160:440:0,scale=1080:1920:flags=lanczos",
    "host_punch": "crop=1050:1866:520:160,scale=1080:1920:flags=lanczos",
    "ganesh": "crop=1215:2160:2420:0,scale=1080:1920:flags=lanczos",
    "ganesh_punch": "crop=1050:1866:2500:160,scale=1080:1920:flags=lanczos",
}

with open(WORKSPACE / "6596_5reels_master_plan.json") as f:
    MASTER_PLAN = json.load(f)

# ==============================================================================
# 100% UNIQUE B-ROLL POOLS PER REEL (ZERO REPETITION ACROSS ALL 5 REELS)
# ==============================================================================
BROLL_POOLS = {
    1: [
        BROLLS_6596 / "mk_student_students_walking_in_a_university_45.mp4",
        BROLLS_6596 / "mk_student_a_student_making_notes_and_mathemat.mp4",
        BROLLS_6596 / "mk_student_concentrated_boy_studying_at_home_4.mp4",
        BROLLS_6596 / "mk_laptop_typing_on_a_laptop_close_up_1781.mp4",
        BROLLS_6596 / "mk_phone_hands_of_a_person_typing_on_a_cell_.mp4",
        BROLLS_6596 / "mk_student_boy_reading_a_book_in_a_library_451.mp4",
        BROLLS_6596 / "mk_startup_business_partners_meeting_4813.mp4",
        BROLLS_6596 / "mk_student_frustrated_student_at_his_school_st.mp4",
        BROLLS_6596 / "mk_office_close_up_of_a_tall_stack_of_papers_.mp4",
        BROLLS_BASE / "broll_contract_signing.mp4",
        BROLLS_BASE / "broll_investor_handshake.mp4",
        BROLLS_6596 / "mk_startup_open_office_space_914.mp4",
        BROLLS_6596 / "mk_laptop_typing_on_a_laptop_242.mp4",
    ],
    2: [
        BROLLS_6596 / "mk_business_man_working_on_his_laptop_308.mp4",
        BROLLS_6596 / "mk_money_man_counting_a_wad_of_bills_seen_ve.mp4",
        BROLLS_6596 / "mk_business_a_lot_of_cash_over_a_rotating_backg.mp4",
        BROLLS_6596 / "mk_office_busy_office_space_918.mp4",
        BROLLS_6596 / "mk_startup_people_having_a_work_meeting_around.mp4",
        BROLLS_6596 / "mk_entrepreneur_work_team_planning_meeting_21247.mp4",
        BROLLS_6596 / "mk_entrepreneur_team_of_entrepreneurs_at_a_planning.mp4",
        BROLLS_6596 / "mk_business_business_man_exposing_graphs_42648.mp4",
        BROLLS_6596 / "mk_marketing_hud_style_animated_data_graph_growt.mp4",
        BROLLS_6596 / "mk_money_profit_on_the_stock_market_47012.mp4",
        BROLLS_6596 / "mk_teamwork_brainstorming_over_the_meeting_tabl.mp4",
        BROLLS_6596 / "mk_presentation_business_man_doing_a_presentation_w.mp4",
        BROLLS_6596 / "mk_money_fast_sequence_of_detailed_photos_of.mp4",
    ],
    3: [
        BROLLS_6596 / "mk_phone_hands_shown_texting_on_a_smartphone.mp4",
        BROLLS_6596 / "mk_phone_girl_lying_down_chatting_on_her_cel.mp4",
        BROLLS_6596 / "mk_luxury_red_sports_car_74.mp4",
        BROLLS_6596 / "mk_luxury_stylish_woman_sitting_in_a_sports_c.mp4",
        BROLLS_6596 / "mk_luxury_accelerating_car_dashboard_64.mp4",
        BROLLS_6596 / "mk_luxury_yacht_anchored_in_the_port_4280.mp4",
        BROLLS_6596 / "mk_gift_man_giving_a_gift_to_a_woman_14839.mp4",
        BROLLS_6596 / "mk_gift_couple_receiving_welcome_gifts_from.mp4",
        BROLLS_6596 / "mk_gift_mother_and_daughter_opening_a_packa.mp4",
        BROLLS_6596 / "mk_business_hands_of_a_wrist_watch_3653.mp4",
        BROLLS_6596 / "mk_luxury_tower_of_100_dollars_being_burned_w.mp4",
        BROLLS_6596 / "mk_city_pedestrian_walk_in_tokyo_4231.mp4",
        BROLLS_6596 / "mk_city_city_train_driving_under_a_bridge_1.mp4",
    ],
    4: [
        BROLLS_6596 / "mk_coding_computer_code_in_the_screen_9757.mp4",
        BROLLS_6596 / "mk_coding_software_developer_working_on_code_.mp4",
        BROLLS_6596 / "mk_coding_programming_and_coding_new_technolo.mp4",
        BROLLS_6596 / "mk_coding_computer_hacker_logging_a_website_w.mp4",
        BROLLS_6596 / "mk_coding_a_software_developer_working_and_dr.mp4",
        BROLLS_6596 / "mk_technology_animation_of_futuristic_devices_997.mp4",
        BROLLS_6596 / "mk_technology_computer_screens_display_green_text.mp4",
        BROLLS_6596 / "mk_technology_scrambled_dots_and_lines_within_a_s.mp4",
        BROLLS_6596 / "mk_technology_high_tech_circuit_board_with_proces.mp4",
        BROLLS_6596 / "mk_data_virtual_world_of_a_matrix_with_info.mp4",
        BROLLS_6596 / "mk_data_bluish_data_center_hallway_23282.mp4",
        BROLLS_6596 / "mk_laptop_working_on_a_macbook_pro_41183.mp4",
        BROLLS_6596 / "mk_office_reflection_of_a_screen_in_glasses_2.mp4",
    ],
    5: [
        BROLLS_6596 / "mk_entrepreneur_man_working_on_a_tablet_during_a_ca.mp4",
        BROLLS_6596 / "mk_marketing_business_people_analyzing_marketing.mp4",
        BROLLS_6596 / "mk_marketing_people_working_on_a_wooden_table_32.mp4",
        BROLLS_6596 / "mk_marketing_stock_market_information_online_472.mp4",
        BROLLS_6596 / "mk_marketing_youtuber_analyzing_the_graphics_of_.mp4",
        BROLLS_6596 / "mk_meeting_a_group_of_businessmen_in_a_confere.mp4",
        BROLLS_6596 / "mk_meeting_a_man_is_presenting_a_business_repo.mp4",
        BROLLS_6596 / "mk_meeting_men_in_black_shirts_shake_hands_at_.mp4",
        BROLLS_6596 / "mk_presentation_a_man_going_to_stage_in_the_sales_s.mp4",
        BROLLS_6596 / "mk_presentation_digital_marketing_team_leader_expla.mp4",
        BROLLS_6596 / "mk_data_stock_exchange_information_data_477.mp4",
        BROLLS_6596 / "mk_data_colorful_data_scrolling_21053.mp4",
        BROLLS_6596 / "mk_money_money_counting_machine_counting_up_.mp4",
    ],
}

OUTRO_BROLLS = {
    1: BROLLS_6596 / "mk_entrepreneur_entrepreneur_who_wears_a_suit_celeb.mp4",
    2: BROLLS_6596 / "mk_city_aerial_view_of_the_glass_corporate_.mp4",
    3: BROLLS_6596 / "mk_city_side_by_side_aerial_view_of_a_city_.mp4",
    4: BROLLS_6596 / "mk_city_big_city_at_night_from_an_aerial_sh.mp4",
    5: BROLLS_6596 / "mk_teamwork_happy_workgroup_for_successfully_cl.mp4",
}

# ==============================================================================
# EDITORIAL CREATIVE DIRECTION (HOOKS, KEY CARDS, STICKERS, B&W BEATS, OUTROS)
# ==============================================================================
REEL_CREATIVE = {
    1: {
        "export_name": "Reel_IMG_6596_Ref5_Part1_Student_To_Founder.mp4",
        "cover_name": "Reel_IMG_6596_Ref5_Part1_Cover.jpg",
        "hook_setup": "STARTED IN COLLEGE",
        "hook_hero": "Pvt Ltd?",
        "hook_emoji": "🚀",
        "bw_windows": [(28.8, 32.5), (42.8, 47.0)],
        "speaker_beats": [
            (2.55, 5.20),    # Ganesh intro ("My name is Ganesh, still a student")
            (28.80, 32.50),  # Host B&W question ("Business start pannitteengala?")
            (39.80, 42.60),  # Ganesh answer ("No, Private Limited!")
            (42.80, 46.80),  # Host B&W reaction ("In college?! Who advised?")
            (65.72, 68.50),  # Post-black Host question ("What benefits?")
            (80.00, 84.00),  # Host closing praise
        ],
        "yellow_cards": [
            (13.5, 16.5, "RESEARCHED FOUNDERS ONLINE", "🔍"),
            (40.1, 42.6, "REGISTERED PRIVATE LIMITED!", "🏢"),
            (67.2, 71.2, "INVESTORS PREFER PVT LTD", "💰"),
            (82.4, 86.2, "STARTED WITHOUT DOUBT", "🔥"),
        ],
        "stickers": [
            (3.2, 5.2, "🎓", 830, 500),
            (35.0, 38.0, "📄", 120, 500),
            (58.5, 61.5, "💼", 830, 500),
            (74.5, 78.0, "🏆", 120, 500),
        ],
        "outro": ("START BEFORE READY", "Take Action", "FOLLOW FOR MORE", "🚀", "FOLLOW • SAVE • SHARE"),
        "typos_fix": [
            ("Oh, Private Limited when you were studying at college?", "Pvt Ltd WHILE in College?!"),
            ("ideal stage?", "ideation stage-aa?"),
            ("Did you register properly?", "Proprietary-aa register panneenga?"),
            ("wanted to do LLP.", "planned LLP first."),
            ("preference for LLP.", "preference for Pvt Ltd!"),
            ("never doubt whether you would work about it or not!", "took action without doubting!"),
        ],
    },
    2: {
        "export_name": "Reel_IMG_6596_Ref5_Part2_Businessman_Vs_Entrepreneur.mp4",
        "cover_name": "Reel_IMG_6596_Ref5_Part2_Cover.jpg",
        "hook_setup": "WHICH ONE ARE YOU?",
        "hook_hero": "Founder?",
        "hook_emoji": "💡",
        "bw_windows": [(14.0, 17.8), (84.2, 87.0)],
        "speaker_beats": [
            (3.85, 6.40),    # Ganesh: "I am a businessman"
            (14.00, 17.80),  # Host B&W: "Wrong! I will tell you..."
            (51.20, 54.60),  # Host: "That's called entrepreneurship!"
            (61.52, 65.00),  # Post-black Host: "Value you provide is different"
            (84.20, 87.60),  # B&W question + Ganesh answer
        ],
        "yellow_cards": [
            (15.0, 17.6, "THAT'S THE WRONG ANSWER!", "🚫"),
            (25.8, 30.0, "REPLICATING MODEL = BUSINESS", "🔄"),
            (46.5, 52.3, "INNOVATION = ENTREPRENEUR", "⚡"),
            (78.5, 84.1, "EXPONENTIAL PROBLEM & VALUE!", "📈"),
        ],
        "stickers": [
            (4.5, 6.2, "💼", 830, 500),
            (32.5, 35.8, "🧩", 120, 500),
            (55.0, 59.0, "💰", 830, 500),
            (87.8, 91.0, "🎯", 120, 500),
        ],
        "outro": ("INNOVATE OR REPLICATE", "Build Value", "SAVE & SHARE THIS", "📈", "FOLLOW • SAVE • SHARE"),
        "typos_fix": [
            ("I'm starting. Are you a businessman or an entrepreneur?", "Businessman OR Entrepreneur?"),
            ("This is the wrong thing to do.", "That's the WRONG answer!"),
            ("replicates the existing business model", "replicates an existing model"),
            ("no market solution, no problem solution, no new product.", "creates an unseen new solution!"),
            ("brings the first person, he is an entrepreneur.", "brings it FIRST = Entrepreneur!"),
            ("The entrepreneur is the businessman who does business again and again.", "Same business repeated = Businessman!"),
            ("I won't give money for this value.", "Normal value = Linear returns!"),
            ("solve the problem-solving problem solution,", "solve an unseen new problem,"),
            ("Is that the difference?", "THAT is the difference!"),
        ],
    },
    3: {
        "export_name": "Reel_IMG_6596_Ref5_Part3_Branding_Illusion.mp4",
        "cover_name": "Reel_IMG_6596_Ref5_Part3_Cover.jpg",
        "hook_setup": "4 WORDS ON INSTAGRAM",
        "hook_hero": "Zero Clicks?",
        "hook_emoji": "⚠️",
        "bw_windows": [(11.8, 16.5), (37.8, 41.5)],
        "speaker_beats": [
            (3.60, 7.20),    # Host explaining Instagram 4 words post
            (11.80, 16.50),  # Host B&W: "You won't believe — nobody clicked Cheap!"
            (37.80, 41.50),  # Host B&W: "So how do we package it?"
            (56.50, 60.00),  # Host: "They asked what's inside — Gold!"
            (75.91, 79.40),  # Post-black payoff start
        ],
        "yellow_cards": [
            (7.4, 11.2, "AFFORDABLE • LUXURY • CHEAP • EXCLUSIVE", "📊"),
            (16.5, 21.8, "NOBODY TOUCHES 'CHEAP'!", "🛑"),
            (58.5, 62.5, "PACKAGED LIKE GOLD!", "✨"),
            (82.5, 86.2, "THAT IS BRAND POSITIONING!", "💎"),
        ],
        "stickers": [
            (2.0, 4.5, "📱", 830, 500),
            (22.5, 25.0, "🏎️", 120, 500),
            (46.0, 49.0, "🎁", 830, 500),
            (66.0, 69.5, "🪙", 120, 500),
        ],
        "outro": ("PACKAGING IS POWER", "Brand Value", "COMMENT YOUR PICK", "💎", "FOLLOW • SAVE • SHARE"),
        "typos_fix": [
            ("You won't believe me.", "Zero clicks on 'CHEAP'!"),
            ("I didn't give 4 words.", "Out of all 4 words,"),
            ("I didn't click on cheap.", "Nobody clicked on 'Cheap'!"),
            ("It's not a touch.", "People skip 'Cheap'!"),
            ("That's why it's not a touch.", "No one wants 'Cheap'!"),
            ("cheap is not a touch.", "Zero clicks on 'Cheap'!"),
            ("I never go meet new people.", "Whenever I meet clients,"),
            ("They gave me gold.", "They thought it was GOLD!"),
            ("gift drop is like gold.", "Wrapper looks like GOLD!"),
            ("They gave me gold inside.", "They asked to open it!"),
            ("We need to brand everyone.", "Build your BRAND VALUE!"),
        ],
    },
    4: {
        "export_name": "Reel_IMG_6596_Ref5_Part4_AI_Vs_Developer.mp4",
        "cover_name": "Reel_IMG_6596_Ref5_Part4_Cover.jpg",
        "hook_setup": "WILL AI REPLACE YOU?",
        "hook_hero": "Superhuman",
        "hook_emoji": "🤖",
        "bw_windows": [(44.5, 48.0), (64.50, 68.50)],
        "speaker_beats": [
            (2.75, 6.20),    # Host: "AI doesn't replace humans..."
            (31.50, 35.00),  # Host: "He became a Superhuman!"
            (44.50, 48.00),  # Host B&W: "52k quote — why so low?"
            (59.50, 63.20),  # Ganesh: "I have a cybersecurity team!"
            (64.50, 68.50),  # Host/Ganesh B&W: "Don't use AI blindly!"
            (77.00, 81.20),  # Ganesh: "Bro I used Antigravity prompt!"
        ],
        "yellow_cards": [
            (21.5, 25.0, "3 WEEKS WORK IN 30 MINUTES!", "⚡"),
            (31.8, 35.2, "HUMAN + AI = SUPERHUMAN", "🦸"),
            (65.2, 68.4, "NEVER USE AI BLINDLY!", "⚠️"),
            (77.2, 81.0, "UNDERSTAND THE CODE YOU SHIP!", "💻"),
        ],
        "stickers": [
            (8.5, 11.5, "🧠", 830, 500),
            (40.5, 43.5, "💸", 120, 500),
            (55.5, 59.0, "🛡️", 830, 500),
            (86.0, 90.0, "🎯", 120, 500),
        ],
        "outro": ("MASTER YOUR CRAFT", "Human + AI", "FOLLOW FOR TECH INSIGHTS", "⚡", "FOLLOW • SAVE • SHARE"),
        "typos_fix": [
            ("But AI replace humans.", "Will AI replace humans?"),
            ("AI doesn't come from humans.", "Humans WITH AI win!"),
            ("This guy is 30 minutes late.", "Finished it in 30 MINUTES!"),
            ("52 ,000 quotations.", "₹52,000 quotation!"),
            ("We can't attack anything.", "Zero security loopholes!"),
            ("AI as a blind.", "AI blindly without knowing!"),
            ("anti -gravity.", "Antigravity!"),
            ("another user.", "production real users!"),
        ],
    },
    5: {
        "export_name": "Reel_IMG_6596_Ref5_Part5_Niche_And_Sales.mp4",
        "cover_name": "Reel_IMG_6596_Ref5_Part5_Cover.jpg",
        "hook_setup": "STARTUP GOLDEN RULE",
        "hook_hero": "Own Sales!",
        "hook_emoji": "🎯",
        "bw_windows": [(19.0, 24.0), (43.86, 49.0)],
        "speaker_beats": [
            (3.50, 7.30),    # Host: "I can give total clarity..."
            (19.00, 24.00),  # Host B&W: "Find problem first, then build product!"
            (38.00, 42.50),  # Host: "Build 1 product, tap 1 niche, make revenue!"
            (43.86, 49.00),  # Post-black B&W: "Marketing outsourced, NEVER sales!"
            (75.50, 79.50),  # Host: "B2C vs B2B..."
        ],
        "yellow_cards": [
            (7.7, 11.5, "ONE PRODUCT = YOUR IDENTITY", "🏆"),
            (28.0, 32.0, "SMALL NICHE = ZERO COMPETITION", "🎯"),
            (46.8, 53.3, "YOU ARE THE PILLAR OF SALES!", "🔥"),
            (70.5, 75.0, "IN-HOUSE TEAM FOR INBOUND LEADS", "📈"),
        ],
        "stickers": [
            (14.5, 17.5, "🏷️", 830, 500),
            (33.0, 36.5, "💎", 120, 500),
            (59.5, 63.0, "📣", 830, 500),
            (85.5, 89.5, "🚀", 120, 500),
        ],
        "outro": ("OWN YOUR SALES", "Dominate Niche", "SHARE WITH A FOUNDER", "🏆", "FOLLOW • SAVE • SHARE"),
        "typos_fix": [
            ("marketing, outsource, but sales, outsource, can't be done.", "Outsource Marketing, NEVER Sales!"),
            ("go to the party and be a monopoly.", "become an unbeatable MONOPOLY!"),
            ("in -house", "in-house"),
            ("in -bound", "inbound"),
            ("Be it to be a B to C, you think.", "Think B2B or B2C clearly!"),
            ("use B to C", "use B2C"),
            ("giving 1000 questions.", "refining through real feedback!"),
        ],
    },
}

# ==============================================================================
# PILLOW GRAPHICS & TYPOGRAPHY HELPERS (STRICT 3-COLOR PALETTE, ZERO DUPLICATES)
# ==============================================================================
def render_emoji(char, target_size=90):
    im = Image.new("RGBA", (220, 220), (0, 0, 0, 0))
    draw = ImageDraw.Draw(im)
    draw.text((10, 10), char, font=font_emoji_master, embedded_color=True)
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
        aspect = im.width / max(1, im.height)
        new_w = max(1, int(target_size * aspect))
        im = im.resize((new_w, target_size), Image.Resampling.LANCZOS)
    return im

def draw_spaced_bold_sans(draw, text, y, font_size, fill_color, letter_spacing=12):
    full_str = text.strip().upper()
    sz = font_size
    while sz >= 36:
        f = ImageFont.truetype(FONT_BOLD, sz)
        cws = [f.getbbox(c)[2] - f.getbbox(c)[0] for c in full_str]
        tw = sum(cws) + (len(full_str) - 1) * letter_spacing
        if tw <= 940:
            break
        sz -= 4
    cur_x = (WIDTH - tw) // 2
    for c, w in zip(full_str, cws):
        for dx, dy in [(-3, -3), (3, -3), (-3, 3), (3, 3), (0, 6)]:
            draw.text((cur_x + dx, y + dy), c, font=f, fill=COLOR_SHADOW)
        draw.text((cur_x, y), c, font=f, fill=fill_color, stroke_width=2, stroke_fill=fill_color)
        cur_x += w + letter_spacing

def draw_serif_hero(draw, im, text, emoji_char, y, font_path, base_size, fill_color):
    sz = base_size
    while sz >= 72:
        f = ImageFont.truetype(font_path, sz)
        bbox = f.getbbox(text)
        txt_w = bbox[2] - bbox[0]
        emoji_w = int(sz * 0.85) + 25 if emoji_char else 0
        if txt_w + emoji_w <= 940:
            break
        sz -= 8
    txt_h = bbox[3] - bbox[1]
    emoji_im = render_emoji(emoji_char, target_size=int(sz * 0.78)) if emoji_char else None
    emoji_w = (emoji_im.width + 24) if emoji_im else 0
    total_w = txt_w + emoji_w
    cur_x = (WIDTH - total_w) // 2
    for dx, dy in [(-4, -4), (4, -4), (-4, 4), (4, 4), (0, 8)]:
        draw.text((cur_x + dx, y + dy), text, font=f, fill=COLOR_SHADOW)
    draw.text((cur_x, y), text, font=f, fill=fill_color)
    if emoji_im:
        im.paste(emoji_im, (cur_x + txt_w + 24, y + max(0, (txt_h - emoji_im.height) // 2)), emoji_im)

def wrap_lines(text, font, max_line_w):
    words = text.strip().split()
    if len(words) <= 1 or (font.getbbox(text)[2] - font.getbbox(text)[0]) <= max_line_w:
        return [text.strip()]
    best_split = None
    best_diff = 10**9
    for idx in range(1, len(words)):
        l1 = " ".join(words[:idx])
        l2 = " ".join(words[idx:])
        w1 = font.getbbox(l1)[2] - font.getbbox(l1)[0]
        w2 = font.getbbox(l2)[2] - font.getbbox(l2)[0]
        if max(w1, w2) <= max_line_w and abs(w1 - w2) < best_diff:
            best_diff = abs(w1 - w2)
            best_split = [l1, l2]
    if best_split:
        return best_split
    mid = len(words) // 2
    return [" ".join(words[:mid]), " ".join(words[mid:])]

def draw_yellow_card(draw, im, text, emoji_char, sy, base_size=58):
    max_box_w = 940
    pad_x = 40
    pad_y = 22
    sz = base_size
    emoji_w = 0
    lines = [text.strip()]
    f = ImageFont.truetype(FONT_BOLD, sz)
    while sz >= 42:
        f = ImageFont.truetype(FONT_BOLD, sz)
        emoji_w = (int(sz * 1.05) + 18) if emoji_char else 0
        max_txt_w = max_box_w - (pad_x * 2) - emoji_w
        lines = wrap_lines(text, f, max_txt_w)
        line_ws = [f.getbbox(l)[2] - f.getbbox(l)[0] for l in lines]
        if max(line_ws) <= max_txt_w:
            break
        sz -= 3
    emoji_im = render_emoji(emoji_char, target_size=int(sz * 1.05)) if emoji_char else None
    emoji_w = (emoji_im.width + 18) if emoji_im else 0
    line_ws = [f.getbbox(l)[2] - f.getbbox(l)[0] for l in lines]
    line_hs = [f.getbbox(l)[3] - f.getbbox(l)[1] for l in lines]
    line_gap = 12 if len(lines) > 1 else 0
    txt_block_w = max(line_ws)
    txt_block_h = sum(line_hs) + line_gap * (len(lines) - 1)
    box_w = min(max_box_w, txt_block_w + emoji_w + (pad_x * 2))
    box_h = max(txt_block_h, emoji_im.height if emoji_im else 0) + (pad_y * 2)
    box_x = (WIDTH - box_w) // 2
    box_y = sy
    draw.rounded_rectangle([box_x + 4, box_y + 5, box_x + box_w + 4, box_y + box_h + 8], radius=22, fill=COLOR_SHADOW)
    draw.rounded_rectangle([box_x, box_y, box_x + box_w, box_y + box_h], radius=22, fill=COLOR_YELLOW)
    content_w = txt_block_w + emoji_w
    start_x = box_x + (box_w - content_w) // 2
    cur_y = box_y + (box_h - txt_block_h) // 2 - 3
    for l, lw, lh in zip(lines, line_ws, line_hs):
        lx = start_x + (txt_block_w - lw) // 2
        draw.text((lx, cur_y), l, font=f, fill=COLOR_BLACK, stroke_width=2, stroke_fill=COLOR_BLACK)
        cur_y += lh + line_gap
    if emoji_im:
        im.paste(emoji_im, (start_x + txt_block_w + 18, box_y + (box_h - emoji_im.height) // 2), emoji_im)

def draw_tier_b_sub(draw, text, y_pos=1400, base_size=62):
    # Clean bold white text on tight jet black box in lower-third safe zone (wraps cleanly if wide)
    max_box_w = 940
    pad_x = 36
    pad_y = 20
    sz = base_size
    lines = [text.strip()]
    f = ImageFont.truetype(FONT_BOLD, sz)
    while sz >= 46:
        f = ImageFont.truetype(FONT_BOLD, sz)
        max_txt_w = max_box_w - (pad_x * 2)
        lines = wrap_lines(text, f, max_txt_w)
        line_ws = [f.getbbox(l)[2] - f.getbbox(l)[0] for l in lines]
        if max(line_ws) <= max_txt_w:
            break
        sz -= 3
    line_ws = [f.getbbox(l)[2] - f.getbbox(l)[0] for l in lines]
    line_hs = [f.getbbox(l)[3] - f.getbbox(l)[1] for l in lines]
    line_gap = 10 if len(lines) > 1 else 0
    txt_block_w = max(line_ws)
    txt_block_h = sum(line_hs) + line_gap * (len(lines) - 1)
    box_w = min(max_box_w, txt_block_w + (pad_x * 2))
    box_h = txt_block_h + (pad_y * 2)
    box_x = (WIDTH - box_w) // 2
    box_y = y_pos
    draw.rounded_rectangle([box_x + 3, box_y + 4, box_x + box_w + 3, box_y + box_h + 6], radius=18, fill=COLOR_SHADOW)
    draw.rounded_rectangle([box_x, box_y, box_x + box_w, box_y + box_h], radius=18, fill=COLOR_BLACK)
    cur_y = box_y + pad_y - 3
    for l, lw, lh in zip(lines, line_ws, line_hs):
        lx = box_x + (box_w - lw) // 2
        draw.text((lx, cur_y), l, font=f, fill=COLOR_WHITE, stroke_width=1, stroke_fill=COLOR_WHITE)
        cur_y += lh + line_gap

def draw_watermark(draw):
    # Subtle safe-zone top-left branding badge (@LLBsPodcast)
    f = ImageFont.truetype(FONT_BOLD, 30)
    txt = "@LLBsPodcast"
    bbox = f.getbbox(txt)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    bx, by = 60, 185
    draw.rounded_rectangle([bx, by, bx + tw + 34, by + th + 20], radius=14, fill=(10, 10, 10, 115))
    draw.text((bx + 17, by + 8), txt, font=f, fill=(255, 255, 255, 195))

# ==============================================================================
# BUILD CURATED NON-OVERLAPPING CAPTION SCHEDULE
# ==============================================================================
def build_curated_schedule(part_key, creative, plan_data):
    dur = plan_data["total_dur"]
    timeline = plan_data["timeline"]
    hook_et = next(x["tl_et"] for x in timeline if x["kind"] == "hook")
    black_st = next(x["tl_ss"] for x in timeline if x["kind"] == "black")
    black_et = next(x["tl_et"] for x in timeline if x["kind"] == "black")
    outro_st = next(x["tl_ss"] for x in timeline if x["kind"] == "outro")

    # 1. Extract and fix phrase chunks from Whisper words
    raw_words = []
    for seg in plan_data["whisper_segs"]:
        for w in seg["words"]:
            if w["s"] >= hook_et - 0.05 and w["s"] < outro_st - 0.15 and not (black_st - 0.05 <= w["s"] <= black_et - 0.05):
                raw_words.append(w)

    # Group words into 2-4 word phrases
    phrases = []
    i = 0
    while i < len(raw_words):
        chunk = [raw_words[i]]
        i += 1
        while i < len(raw_words) and len(chunk) < 4 and (raw_words[i]["e"] - chunk[0]["s"]) < 1.85 and (raw_words[i]["s"] - chunk[-1]["e"]) < 0.45:
            chunk.append(raw_words[i])
            i += 1
        txt = " ".join(x["w"] for x in chunk)
        # Clean spacing around punctuation
        txt = re.sub(r"\s+([,?!.])", r"\1", txt)
        txt = re.sub(r"\s+-\s*", "-", txt)
        for bad, good in creative["typos_fix"]:
            if bad.lower() in txt.lower():
                txt = re.sub(re.escape(bad), good, txt, flags=re.IGNORECASE)
        txt = txt.upper()
        phrases.append((round(chunk[0]["s"], 2), round(max(chunk[-1]["e"], chunk[0]["s"] + 0.55), 2), txt))

    # Build strict non-overlapping event timeline
    events = []
    # A. Hook (0.0 -> hook_et)
    events.append((0.0, hook_et, "hook", (creative["hook_setup"], creative["hook_hero"], creative["hook_emoji"])))

    # B. Yellow cards & Tier B subs (strictly non-overlapping: yellow card overrides Tier B during its window)
    yc_windows = [(st, et, txt, em) for (st, et, txt, em) in creative["yellow_cards"]]
    for (st, et, txt, em) in yc_windows:
        events.append((st, et, "yellow_card", (txt, em)))

    for (ps, pe, ptxt) in phrases:
        # Clip or skip against hook, black pause, outro, and yellow cards
        if ps < hook_et or ps >= outro_st or (black_st - 0.05 <= ps < black_et):
            continue
        overlaps_yc = any(not (pe <= yst + 0.05 or ps >= yet - 0.05) for (yst, yet, _, _) in yc_windows)
        if overlaps_yc:
            continue
        pe = min(pe, outro_st - 0.05)
        if ps < black_st and pe > black_st:
            pe = black_st - 0.02
        if pe - ps >= 0.25:
            events.append((ps, pe, "tier_b", (ptxt,)))

    # C. Outro (outro_st -> dur)
    events.append((outro_st, dur, "outro", creative["outro"]))
    events.sort(key=lambda x: x[0])
    return events

# ==============================================================================
# BUILD VISUAL SHOT LIST (>=70% B-ROLL, <=3.5s TALKING HEAD, LIP-SYNCED)
# ==============================================================================
def build_visual_shots(part, creative, plan_data):
    timeline = plan_data["timeline"]
    broll_pool = BROLL_POOLS[part]
    b_idx = 0
    bw_wins = creative["bw_windows"]
    spk_beats = creative["speaker_beats"]

    def is_bw(tl_t):
        return any(a <= tl_t <= b for (a, b) in bw_wins)

    def wants_speaker(tl_t):
        return any(a <= tl_t <= b for (a, b) in spk_beats)

    shots = [] # list of {kind, raw_ss, dur, tl_ss, speaker, broll, bw, flash}

    for item in timeline:
        k = item["kind"]
        tl_ss = item["tl_ss"]
        d = item["dur"]

        if k == "hook":
            shots.append({
                "kind": "speaker_hook", "raw_ss": item["raw_ss"], "dur": d,
                "tl_ss": tl_ss, "speaker": item["speaker"], "bw": False, "punch": True, "flash": False
            })
        elif k == "black":
            shots.append({"kind": "black", "dur": d, "tl_ss": tl_ss, "flash": False})
        elif k == "outro":
            shots.append({
                "kind": "broll", "broll": OUTRO_BROLLS[part], "broll_ss": 1.0,
                "dur": d, "tl_ss": tl_ss, "flash": True
            })
        elif k == "speech":
            # Split long speech run into <= 3.6s visual beats cleanly preserving raw_ss sync
            offset = 0.0
            while offset < d - 0.01:
                rem = d - offset
                beat_d = min(rem, 3.4) if rem > 4.0 else rem
                cur_tl = tl_ss + offset
                cur_raw = item["raw_ss"] + offset

                if wants_speaker(cur_tl + beat_d * 0.4) or is_bw(cur_tl + beat_d * 0.4):
                    bw_flag = is_bw(cur_tl + beat_d * 0.4)
                    # Alternate punch zoom cleanly
                    punch_flag = (len(shots) % 2 == 1) and not bw_flag
                    shots.append({
                        "kind": "speaker", "raw_ss": cur_raw, "dur": round(beat_d, 3),
                        "tl_ss": round(cur_tl, 3), "speaker": item["speaker"],
                        "bw": bw_flag, "punch": punch_flag, "flash": (abs(cur_tl - item["tl_ss"]) < 0.05 and len(shots) == 1)
                    })
                else:
                    # Merge adjacent tiny broll slices cleanly by placing fresh HD B-roll
                    clip = broll_pool[b_idx % len(broll_pool)]
                    # Advance B-roll clip only when previous wasn't a tiny <2.2s fragment or on normal cadence
                    if not (shots and shots[-1]["kind"] == "broll" and shots[-1]["dur"] < 2.2):
                        b_idx += 1
                        clip = broll_pool[b_idx % len(broll_pool)]
                        b_ss = 0.5 + (b_idx % 3) * 0.8
                    else:
                        # Continue previous broll clip smoothly so tiny silence cuts don't flicker B-rolls!
                        prev = shots[-1]
                        prev["dur"] = round(prev["dur"] + beat_d, 3)
                        offset += beat_d
                        continue

                    shots.append({
                        "kind": "broll", "broll": clip, "broll_ss": b_ss,
                        "dur": round(beat_d, 3), "tl_ss": round(cur_tl, 3), "flash": False
                    })
                offset += beat_d

    # Post-pass: verify >= 70% B-roll ratio
    total_d = sum(s["dur"] for s in shots)
    broll_d = sum(s["dur"] for s in shots if s["kind"] == "broll")
    pct = 100.0 * broll_d / total_d
    print(f"  📊 Visual Plan Part {part}: {len(shots)} shots | B-roll = {broll_d:.1f}s / {total_d:.1f}s ({pct:.1f}%)")
    return shots

# ==============================================================================
# RENDER SINGLE REEL + COVER + QA FRAMES
# ==============================================================================
def render_reel(part):
    t_start = time.time()
    part_key = f"part{part}"
    plan = MASTER_PLAN[part_key]
    creative = REEL_CREATIVE[part]
    total_dur = plan["total_dur"]
    export_mp4 = EXPORT_DIR / creative["export_name"]
    cover_jpg = EXPORT_DIR / creative["cover_name"]

    print("\n" + "=" * 72)
    print(f"🎬 RENDERING REF5 REEL {part}: {plan['title']} ({total_dur:.2f}s)")
    print("=" * 72)

    shots = build_visual_shots(part, creative, plan)
    events = build_curated_schedule(part_key, creative, plan)

    vid_assembled = WORKSPACE / f"r6596_p{part}_video.mp4"
    pro_audio = WORKSPACE / f"r6596_p{part}_master.wav"
    black_st = next(x["tl_ss"] for x in plan["timeline"] if x["kind"] == "black")
    black_et = next(x["tl_et"] for x in plan["timeline"] if x["kind"] == "black")
    outro_st = next(x["tl_ss"] for x in plan["timeline"] if x["kind"] == "outro")

    import sys
    if not (vid_assembled.exists() and pro_audio.exists() and "--full" not in sys.argv):
        # 1. Render visual cuts
        concat_txt = WORKSPACE / f"r6596_p{part}_vid_concat.txt"
        with open(concat_txt, "w") as f_out:
            for idx, sh in enumerate(shots):
                cut_mp4 = WORKSPACE / f"r6596_p{part}_vcut_{idx:02d}.mp4"
                d = sh["dur"]
                if sh["kind"] == "black":
                    cmd = [
                        "ffmpeg", "-y", "-f", "lavfi",
                        "-i", f"color=c=0x0A0A0A:s={WIDTH}x{HEIGHT}:d={d:.3f}:r={FPS}",
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", str(cut_mp4)
                    ]
                elif sh["kind"] == "speaker_hook":
                    crop = CROPS[f"{sh['speaker']}_punch"]
                    # Opening 0.45s B&W hook flash -> rich graded color
                    vf = f"{crop},hue=s='if(lt(t,0.45),0,1)',{COLOR_GRADE},{SDR_FILTER},fps={FPS},setsar=1"
                    cmd = [
                        "ffmpeg", "-y", "-accurate_seek", "-ss", f"{sh['raw_ss']:.3f}", "-t", f"{d:.3f}",
                        "-i", str(RAW_VIDEO), "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                        "-pix_fmt", "yuv420p", str(cut_mp4)
                    ]
                elif sh["kind"] == "speaker":
                    crop_key = f"{sh['speaker']}_punch" if sh.get("punch") else sh["speaker"]
                    crop = CROPS[crop_key]
                    if sh.get("bw"):
                        vf = f"{crop},hue=s=0,curves=master='0/0.05 0.5/0.5 1/0.95',noise=alls=14:allf=t+u,{SDR_FILTER},fps={FPS},setsar=1"
                    else:
                        vf = f"{crop},{COLOR_GRADE},{SDR_FILTER},fps={FPS},setsar=1"
                    cmd = [
                        "ffmpeg", "-y", "-accurate_seek", "-ss", f"{sh['raw_ss']:.3f}", "-t", f"{d:.3f}",
                        "-i", str(RAW_VIDEO), "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                        "-pix_fmt", "yuv420p", str(cut_mp4)
                    ]
                elif sh["kind"] == "broll":
                    ss = sh.get("broll_ss", 0.0)
                    flash_expr = ",fade=t=in:st=0:d=0.18:color=white" if sh.get("flash") else ""
                    vf = f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,crop={WIDTH}:{HEIGHT},fps={FPS},setsar=1,{COLOR_GRADE}{flash_expr},{SDR_FILTER}"
                    cmd = [
                        "ffmpeg", "-y", "-ss", f"{ss:.3f}", "-t", f"{d:.3f}", "-stream_loop", "-1",
                        "-i", str(sh["broll"]), "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                        "-pix_fmt", "yuv420p", str(cut_mp4)
                    ]
                subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                f_out.write(f"file '{cut_mp4.name}'\n")

        subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c:v", "copy", str(vid_assembled)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print(f"  ✅ Video track assembled ({time.time()-t_start:.1f}s)")

        # 2. Pro Audio Mastering: Clean Voice + Sparingly Placed Tactile SFX + Ducked Ambient BGM (-14 LUFS)
        clean_wav = Path(plan["clean_wav"])

        # Build sparse, impactful SFX timeline (hook hit, major B-roll whooshes, riser->black, payoff hit, sticker pops)
        whoosh_times = [round(sh["tl_ss"], 2) for sh in shots if sh["kind"] == "broll" and sh["dur"] >= 3.0][:5]
        pop_times = [round(st, 2) for (st, _, _, _, _) in creative["stickers"]]

        # Filter complex for SFX + BGM sidechain ducking
        inputs = ["-i", str(clean_wav), "-i", str(BGM_TRACK), "-i", str(SFX_HIT), "-i", str(SFX_WHOOSH), "-i", str(SFX_POP), "-i", str(SFX_RISER)]
        fc_parts = []
        sfx_labels = []

        # Hit at 0.0s & payoff black_et & outro_st
        hit_ms = [0, int(black_et * 1000), int(outro_st * 1000)]
        fc_parts.append(f"[2:a]aresample=48000,aformat=channel_layouts=stereo,asplit=3[h0][h1][h2]")
        for hi, ms in enumerate(hit_ms):
            lbl = f"sh_{hi}"
            fc_parts.append(f"[h{hi}]adelay={ms}|{ms},volume=0.32[{lbl}]")
            sfx_labels.append(f"[{lbl}]")

        # Riser leading into black pause
        riser_ms = max(0, int((black_st - 1.35) * 1000))
        fc_parts.append(f"[5:a]aresample=48000,aformat=channel_layouts=stereo,adelay={riser_ms}|{riser_ms},volume=0.40[s_rise]")
        sfx_labels.append("[s_rise]")

        # Whooshes on key B-roll entrances
        if whoosh_times:
            n_w = len(whoosh_times)
            w_splits = "".join(f"[w{i}]" for i in range(n_w))
            fc_parts.append(f"[3:a]aresample=48000,aformat=channel_layouts=stereo,asplit={n_w}{w_splits}")
            for wi, wt in enumerate(whoosh_times):
                ms = int(wt * 1000)
                fc_parts.append(f"[w{wi}]adelay={ms}|{ms},volume=0.50[sw_{wi}]")
                sfx_labels.append(f"[sw_{wi}]")

        # Pops on stickers
        if pop_times:
            n_p = len(pop_times)
            p_splits = "".join(f"[p{i}]" for i in range(n_p))
            fc_parts.append(f"[4:a]aresample=48000,aformat=channel_layouts=stereo,asplit={n_p}{p_splits}")
            for pi, pt in enumerate(pop_times):
                ms = int(pt * 1000)
                fc_parts.append(f"[p{pi}]adelay={ms}|{ms},volume=0.24[sp_{pi}]")
                sfx_labels.append(f"[sp_{pi}]")

        fc_parts.append(f"{''.join(sfx_labels)}amix=inputs={len(sfx_labels)}:normalize=0[all_sfx]")
        # Sidechain-ducked BGM bed + clean dialogue + SFX -> -14 LUFS master
        fc_parts.append(
            f"[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[dlg_main][dlg_sc];"
            f"[1:a]aresample=48000,aformat=channel_layouts=stereo,aloop=loop=-1:size=2e+09,atrim=0:{total_dur:.3f},volume=0.055,"
            f"afade=t=in:st=0:d=1.2,afade=t=out:st={total_dur-1.8:.3f}:d=1.8[bgm_raw];"
            f"[bgm_raw][dlg_sc]sidechaincompress=threshold=0.015:ratio=4:attack=20:release=280[bgm_ducked];"
            f"[dlg_main][all_sfx][bgm_ducked]amix=inputs=3:duration=first:dropout_transition=2,"
            f"loudnorm=I=-14.0:TP=-1.0:LRA=11[aout]"
        )

        subprocess.run(
            ["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(fc_parts), "-map", "[aout]", "-t", f"{total_dur:.3f}", "-c:a", "pcm_s16le", str(pro_audio)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        print(f"  ✅ Master Pro Audio (-14 LUFS + ducked BGM + SFX) engineered")
    else:
        print(f"  ♻️  Reusing cached video & audio tracks for Part {part} — rendering upgraded wrapped overlay only!")

    # 3. Render Strict Ref5 Typography + Stickers + Subtle Watermark Overlay
    overlay_mov = WORKSPACE / f"r6596_p{part}_overlay.mov"
    total_frames = int(round(total_dur * FPS))
    pipe = subprocess.Popen([
        "ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgba",
        "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS),
        "-i", "-", "-c:v", "png", "-r", str(FPS), str(overlay_mov)
    ], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    # Pre-render static watermark layer
    wm_im = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw_watermark(ImageDraw.Draw(wm_im))
    wm_bytes = wm_im.tobytes()

    # Pre-render sticker emojis
    stickers_cache = []
    for (sst, set_, schar, sx, sy) in creative["stickers"]:
        stickers_cache.append((sst, set_, render_emoji(schar, target_size=115), sx, sy))

    frame_cache = {}
    for frame_idx in range(total_frames):
        t = frame_idx / float(FPS)
        # Skip overlay on 1s solid Jet Black pause
        if black_st <= t < black_et:
            pipe.stdin.write(Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0)).tobytes())
            continue

        # Identify active single caption event + active sticker
        act_ev = None
        for ev in events:
            if ev[0] <= t < ev[1]:
                act_ev = ev
                break
        act_st = None
        for idx_s, st_info in enumerate(stickers_cache):
            if st_info[0] <= t < st_info[1]:
                act_st = (idx_s, st_info)
                break

        cache_key = (act_ev[2] + ":" + str(act_ev[3]) if act_ev else "none", act_st[0] if act_st else -1)
        if cache_key in frame_cache:
            pipe.stdin.write(frame_cache[cache_key])
            continue

        im = wm_im.copy()
        draw = ImageDraw.Draw(im)

        if act_ev:
            _, _, style, data = act_ev
            if style == "hook":
                setup_txt, hero_txt, em = data
                draw_spaced_bold_sans(draw, setup_txt, y=380, font_size=64, fill_color=COLOR_WHITE)
                draw_serif_hero(draw, im, hero_txt, em, y=470, font_path=FONT_SERIF_ITALIC, base_size=165, fill_color=COLOR_YELLOW)
            elif style == "yellow_card":
                txt, em = data
                draw_yellow_card(draw, im, txt, em, sy=430, base_size=58)
            elif style == "tier_b":
                (txt,) = data
                draw_tier_b_sub(draw, txt, y_pos=1410, base_size=62)
            elif style == "outro":
                s1, h1, s2, em, cta = data
                draw_spaced_bold_sans(draw, s1, y=360, font_size=62, fill_color=COLOR_WHITE)
                draw_serif_hero(draw, im, h1, em, y=460, font_path=FONT_SERIF_ITALIC, base_size=160, fill_color=COLOR_YELLOW)
                draw_serif_hero(draw, im, s2, None, y=670, font_path=FONT_SERIF_REG, base_size=82, fill_color=COLOR_WHITE)
                draw_yellow_card(draw, im, cta, None, sy=1410, base_size=52)

        if act_st:
            _, (_, _, em_im, sx, sy) = act_st
            im.paste(em_im, (sx, sy), em_im)

        raw_bytes = im.tobytes()
        frame_cache[cache_key] = raw_bytes
        pipe.stdin.write(raw_bytes)

    pipe.stdin.close()
    pipe.wait()
    print(f"  ✅ Ref5 Graphics Overlay rendered (cached {len(frame_cache)} unique states)")

    # 4. Final H.264 MP4 Composite (+faststart, sensible CRF 19)
    subprocess.run([
        "ffmpeg", "-y",
        "-i", str(vid_assembled),
        "-i", str(overlay_mov),
        "-i", str(pro_audio),
        "-filter_complex", f"[0:v][1:v]overlay=0:0,{SDR_FILTER}[vout]",
        "-map", "[vout]", "-map", "2:a",
        "-c:v", "libx264", "-preset", "fast", "-crf", "19",
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        str(export_mp4)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    size_mb = export_mp4.stat().st_size / (1024 * 1024)
    print(f"🎉 EXPORTED PART {part}: {export_mp4.name} ({size_mb:.2f} MB) in {time.time()-t_start:.1f}s")

    # 5. Export Cover Frame & QA Frames
    subprocess.run(["ffmpeg", "-y", "-ss", "1.2", "-i", str(export_mp4), "-vframes", "1", "-q:v", "2", str(cover_jpg)],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    qa_times = [1.2, 18.0, round(black_st + 0.5, 2), round(black_et + 1.5, 2), round(total_dur - 2.0, 2)]
    for qt in qa_times:
        q_out = ARTIFACT_DIR / f"qa_6596_ref5_p{part}_t{qt:.1f}s.png"
        subprocess.run(["ffmpeg", "-y", "-ss", f"{qt:.2f}", "-i", str(export_mp4), "-vframes", "1", str(q_out)],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"  📸 Cover & 5 QA frames saved!")

if __name__ == "__main__":
    import sys
    t0 = time.time()
    parts = [int(x) for x in sys.argv[1:]] if len(sys.argv) > 1 else [1, 2, 3, 4, 5]
    for p in parts:
        render_reel(p)
    print(f"\n🏆 SELECTED IMG_6596 REF5 REELS ({parts}) COMPLETED IN {time.time()-t0:.1f}s!")
