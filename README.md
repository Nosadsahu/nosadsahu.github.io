# Coastal Resilience Explorer

Run the dashboard with Python 3.12 and Streamlit.

    pip install -r requirements.txt
    streamlit run streamlit_app.py

For Streamlit Community Cloud, select this branch and use `streamlit_app.py` as the entry point. The bundled interface runs its CSV analyses in the visitor's browser.

To use the supplied example, choose **Load synthetic example**, review the complete-case exclusion option and choose **Run analysis**. The Vertex Evidence Lab opens after this initial analysis. Append `?view=vertex-evidence` to the app URL to jump to the lab when the results are ready.

After **Run analysis**, open **AI/ML analysis**, select environmental predictors and choose **Train forest and GAM**. The default response is observed RaoQ. A CSV with columns `station,response` supplies a measured alternative. Use station-prefix validation when prefixes identify real sampling groups. Both models use identical folds. The scenario panel shows each model’s baseline, changed prediction and difference in response units. The model ZIP contains validation metrics, held-out predictions, scenario inputs and estimates, and a station-specific response curve. Use `?view=ai-ml` to jump to the panel after the initial analysis.

To rebuild the interface from source, use Node.js 22.13+ in the frontend directory and run `npm ci` followed by `npm run build`. Commit the rebuilt dashboard directory before deploying.

Both the browser example and the R download contain the same generated dataset of 24 fictitious stations and 32 fictitious taxa.
