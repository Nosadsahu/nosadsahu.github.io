from pathlib import Path

import streamlit as st
from streamlit.components.v1 import declare_component

st.set_page_config(page_title="Coastal Resilience Explorer", page_icon="🌊", layout="wide")
st.html("""
<style>
.stMainBlockContainer {padding: 3.5rem 0 0; max-width: none;}
iframe[title$="coastal_explorer"] {width: 100%; height: calc(100dvh - 3.5rem); border: 0;}
</style>
""")
frontend = Path(__file__).resolve().parent / "dashboard"
dashboard = declare_component("coastal_explorer", path=str(frontend))
dashboard(section=st.query_params.get("view", ""), key="explorer")
