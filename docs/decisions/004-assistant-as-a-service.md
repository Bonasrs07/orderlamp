# 4. The assistant is a separate service, and prices never come from the search index

**Context.** AI calls are slow and can fail or run out. Prices change, and an index goes stale without anyone noticing.

**Decision.** The assistant is its own service, with no access to the sales database. The API sends the current menu with each question, sorted by price. For the manager it also sends three short reports on sales, products and stock. Plain code writes them, with every sum and comparison done, because a model repeats a number well and calculates it badly. Search covers only the manuals, joining meaning and words. When the model fails or the daily limit is reached, the person sees the closest section of the manual, labelled as such.

**Cost.** One more thing to deploy, and the menu and the reports travel with every question. That is fine for fourteen dishes and would not be for thousands. The assistant answers only what the reports already say: "sales on Tuesday two months ago" is not there.
