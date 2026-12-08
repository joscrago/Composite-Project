#!/usr/bin/env bash
# Rebuild every number, figure and deliverable of the design project from the design definitions.
# Needs: Python 3 with numpy/matplotlib/scipy, Node 18+ with the `docx` package (npm i -g docx), LibreOffice (for the
# table of contents). Optional: MATLAB or Octave for the MATLAB comparison (run design_project_main first).
set -euo pipefail
cd "$(dirname "$0")"
python3 designs.py                      # designs.json, entries.json, ../plymap_*.json
python3 gen_matlab.py                   # ../../../matlab/design_project/design_definitions.m
node results.js                         # results.json: every design x load case x criterion (app engine)
node extra.js                           # extra.json: ply areas, pieces, lowest R per region
node mapdata.js                         # mapdata.json: fine R grids and buckling along the tube for the figures
node sens.js                            # sens.json: misalignment, load direction, geometry sensitivity
python3 tailored_hand.py                # tailored_hand.json: Appendix A numbers at x = 6 in
if [ -f ../../../matlab/design_project/results_matlab.csv ]; then python3 compare_matlab.py; fi
python3 figures.py                      # fig/*.png
python3 sheets.py                       # Ply_Drop_Layup_Diagrams.pdf (+ sheets/*.png)
node report.js                          # Design_Project_Report.docx (TOC fields empty)
python3 toc.py Design_Project_Report.docx Design_Project_Report_final.docx   # fills the TOC and lists
echo "Done: Design_Project_Report_final.docx and Ply_Drop_Layup_Diagrams.pdf"
