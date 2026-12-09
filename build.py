#!/usr/bin/env python3
"""Build the single-file version of the site (for Claude Artifacts or
any host that wants one file). Usage: python3 build.py [out.html]"""
import sys, os, base64, re

here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, 'index.html'), encoding='utf-8').read()
frag = src.split('<!-- ARTIFACT-START -->')[1].split('<!-- ARTIFACT-END -->')[0]
css = open(os.path.join(here, 'style.css'), encoding='utf-8').read()
orbix_icons_path = os.path.join(here, 'orbix-unit-icons.js')
orbix_unit_icons = open(orbix_icons_path, encoding='utf-8').read() if os.path.exists(orbix_icons_path) else ''
orbix_projects = open(os.path.join(here, 'orbix-projects.js'), encoding='utf-8').read()
orbix_live_sync_path = os.path.join(here, 'orbix-live-sync.js')
orbix_live_sync = open(orbix_live_sync_path, encoding='utf-8').read() if os.path.exists(orbix_live_sync_path) else ''
orbix_decors_path = os.path.join(here, 'orbix-decors-catalog.js')
orbix_decors = open(orbix_decors_path, encoding='utf-8').read() if os.path.exists(orbix_decors_path) else ''
orbix_decors_para_path = os.path.join(here, 'orbix-decors-parametric.js')
orbix_decors_para = open(orbix_decors_para_path, encoding='utf-8').read() if os.path.exists(orbix_decors_para_path) else ''
orbix_core = open(os.path.join(here, 'orbix-core.js'), encoding='utf-8').read()
orbix_plan = open(os.path.join(here, 'orbix-plan.js'), encoding='utf-8').read()
dado_tex_path = os.path.join(here, 'orbix-dado-textures.js')
orbix_dado_tex = open(dado_tex_path, encoding='utf-8').read() if os.path.exists(dado_tex_path) else ''
floor_tex_path = os.path.join(here, 'orbix-floor-textures.js')
orbix_floor_tex = open(floor_tex_path, encoding='utf-8').read() if os.path.exists(floor_tex_path) else ''
countertop_tex_path = os.path.join(here, 'orbix-countertop-textures.js')
orbix_countertop_tex = open(countertop_tex_path, encoding='utf-8').read() if os.path.exists(countertop_tex_path) else ''
orbix_3d = open(os.path.join(here, 'orbix-3d.js'), encoding='utf-8').read()
orbix_ui = open(os.path.join(here, 'orbix-ui.js'), encoding='utf-8').read()
orbix_prod3d_path = os.path.join(here, 'orbix-prod3d.js')
orbix_prod3d = open(orbix_prod3d_path, encoding='utf-8').read() if os.path.exists(orbix_prod3d_path) else ''
orbix_cq_path = os.path.join(here, 'orbix-client-quote.js')
orbix_cq = open(orbix_cq_path, encoding='utf-8').read() if os.path.exists(orbix_cq_path) else ''
orbix_qh_path = os.path.join(here, 'orbix-quote-history.js')
orbix_qh = open(orbix_qh_path, encoding='utf-8').read() if os.path.exists(orbix_qh_path) else ''
orbix_logs_path = os.path.join(here, 'orbix-logs.js')
orbix_logs = open(orbix_logs_path, encoding='utf-8').read() if os.path.exists(orbix_logs_path) else ''
orbix_a4_path = os.path.join(here, 'orbix-a4-drawings.js')
orbix_a4 = open(orbix_a4_path, encoding='utf-8').read() if os.path.exists(orbix_a4_path) else ''
js = open(os.path.join(here, 'app.js'), encoding='utf-8').read()
lam_cat_path = os.path.join(here, 'orbix-laminates-catalog.js')
orbix_lam_cat = open(lam_cat_path, encoding='utf-8').read() if os.path.exists(lam_cat_path) else ''
lam_tex_path = os.path.join(here, 'orbix-laminate-textures.js')
orbix_lam_tex = open(lam_tex_path, encoding='utf-8').read() if os.path.exists(lam_tex_path) else ''
pwa_js = open(os.path.join(here, 'pwa.js'), encoding='utf-8').read()

logo_path = os.path.join(here, 'logo.jpeg')
if os.path.exists(logo_path):
    b64_logo = 'data:image/jpeg;base64,' + base64.b64encode(open(logo_path, 'rb').read()).decode('utf-8')
    frag = frag.replace('src="logo.jpeg"', 'src="' + b64_logo + '"')

furn_icon_path = os.path.join(here, 'icon-furniture.png')
if os.path.exists(furn_icon_path):
    b64_furn = 'data:image/png;base64,' + base64.b64encode(open(furn_icon_path, 'rb').read()).decode('utf-8')
    frag = frag.replace('src="icon-furniture.png"', 'src="' + b64_furn + '"')

cook_icon_path = os.path.join(here, 'icon-cookscape-unit.png')
if os.path.exists(cook_icon_path):
    b64_cook = 'data:image/png;base64,' + base64.b64encode(open(cook_icon_path, 'rb').read()).decode('utf-8')
    frag = frag.replace('src="icon-cookscape-unit.png"', 'src="' + b64_cook + '"')

gif_journey_path = os.path.join(here, 'cookscape-2d-to-3d-journey.gif')
if os.path.exists(gif_journey_path):
    b64_gif = 'data:image/gif;base64,' + base64.b64encode(open(gif_journey_path, 'rb').read()).decode('utf-8')
    frag = frag.replace('src="cookscape-2d-to-3d-journey.gif"', 'src="' + b64_gif + '"')
    frag = frag.replace('src="assets/cookscape-2d-to-3d-journey.gif"', 'src="' + b64_gif + '"')

frag = re.sub(r'<link rel="stylesheet" href="style\.css[^"]*">', '<style>\n' + css + '\n</style>', frag)
all_js = '<script>\n' + orbix_unit_icons + '\n' + orbix_projects + '\n' + orbix_live_sync + '\n' + orbix_decors + '\n' + orbix_decors_para + '\n' + orbix_core + '\n' + orbix_plan + '\n' + orbix_dado_tex + '\n' + orbix_floor_tex + '\n' + orbix_countertop_tex + '\n' + orbix_lam_tex + '\n' + orbix_3d + '\n' + orbix_ui + '\n' + orbix_prod3d + '\n' + orbix_cq + '\n' + orbix_qh + '\n' + orbix_logs + '\n' + orbix_a4 + '\n' + js + '\n' + orbix_lam_cat + '\n' + pwa_js + '\n</script>'
pattern = r'(?:<script src="orbix-unit-icons\.js[^"]*"></script>\s*)?<script src="orbix-projects\.js[^"]*"></script>\s*(?:<script src="orbix-live-sync\.js[^"]*"></script>\s*)?(?:<script src="orbix-decors-catalog\.js[^"]*"></script>\s*)?(?:<script src="orbix-decors-parametric\.js[^"]*"></script>\s*)?<script src="orbix-core\.js[^"]*"></script>\s*<script src="orbix-plan\.js[^"]*"></script>\s*(?:<script src="orbix-dado-textures\.js[^"]*"></script>\s*)?(?:<script src="orbix-floor-textures\.js[^"]*"></script>\s*)?(?:<script src="orbix-countertop-textures\.js[^"]*"></script>\s*)?<script src="orbix-3d\.js[^"]*"></script>\s*<script src="orbix-ui\.js[^"]*"></script>\s*(?:<script src="orbix-prod3d\.js[^"]*"></script>\s*)?(?:<script src="orbix-client-quote\.js[^"]*"></script>\s*)?(?:<script src="orbix-quote-history\.js[^"]*"></script>\s*)?(?:<script src="orbix-logs\.js[^"]*"></script>\s*)?(?:<script src="orbix-a4-drawings\.js[^"]*"></script>\s*)?<script src="app\.js[^"]*"></script>\s*(?:<script src="orbix-laminates-catalog\.js[^"]*"></script>\s*)?<script src="pwa\.js[^"]*"></script>'
frag = re.sub(pattern, lambda m: all_js, frag, flags=re.DOTALL)
out = frag.strip() + '\n'
dest = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'dist-single.html')
open(dest, 'w', encoding='utf-8').write(out)
print(dest, len(out), 'bytes')
