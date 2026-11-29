# Selbuy AI Recommendation Module

Hybrid recommender from the FYP proposal (Sections 4.3, 7.3, 7.4, 8.4, 8.5):
**content-based filtering + item-based collaborative filtering + popularity for cold start**.

```
selbuy_ml/
├── data/rees46_sample.csv.gz     1-in-40 user sample of the Kaggle REES46 dataset (2.7M events)
├── training/
│   ├── prepare_sample.sh         builds the sample from archive/2019-Oct.csv + 2019-Nov.csv (14 GB)
│   ├── train_evaluate.py         cleaning, split, 4 models, weight tuning, metrics, charts
│   └── requirements.txt
├── artifacts/                    output of training (do not edit by hand)
│   ├── selbuy_model.json         model card: tuned weights, event weights, category priors, metrics
│   ├── results_test.csv          P@K, R@K, MAP@K, NDCG@K, Hit@K for K = 5, 10, 20
│   ├── weight_grid.csv           validation score of every weight combination
│   └── charts/                   eda.png, test_benchmark.png, weight_grid.png
└── service/
    ├── app.py                    FastAPI service used by the Node backend
    └── requirements.txt
```

## 1. Dataset

[eCommerce behavior data from multi category store](https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store)
(REES46, Kaggle), October and November 2019: `view`, `cart`, and `purchase` events with
`category_code`, `brand`, and `price`, the same signals the proposal lists.

The full files are 110M rows and 14 GB, so every event of **1 in 40 shoppers** is kept
(`user_id % 40 == 0`). This keeps each sampled shopper's whole journey.

Preprocessing (`load_and_clean`):
- remove incomplete rows, invalid prices, and exact duplicates
- keep the 25k most-interacted products
- drop users with fewer than 3 products and products with fewer than 5 users
- split by time: 70% train, 15% validation, 15% test

## 2. Models

| Model | Idea |
|---|---|
| Popularity | Weighted views, carts, and purchases (last 14 days count more). Used for new users. |
| Content-based | TF-IDF over category (3 levels), brand, and price range. User profile = weighted sum of what they interacted with. |
| Item-based CF | Item-to-item cosine similarity with top-50 neighbours (Sarwar et al., 2001; Linden et al., 2003). |
| Hybrid | `w_content·content + w_cf·cf + w_pop·popularity`. Weights are tuned on validation data. |

Event weights: view 1, cart 3, purchase 5, with a 21-day half-life time decay.

### Two evaluation scenarios
1. **Standard**: every product has interaction history.
2. **Cold-start**: 30% of products are treated as brand-new listings with no history.
   This matches Selbuy, where each used item is one-of-a-kind.

Weights are chosen by the average validation NDCG@10 of both scenarios. Weight sets within 1% of
the best are treated as equal, and the tie is broken towards the higher content weight.
REES46 has no titles or descriptions, so content is under-measured here, while Selbuy listings
have both.

## 3. Results (test set, last 15% of time)

Data after cleaning: **2,236,203 events, 70,949 shoppers, 24,951 products,
122 categories, 1,548 brands**
(2,118,143 views, 82,952 carts, 35,108 purchases).

Tuned hybrid weights: **content 0.1, collaborative 0.3, popularity 0.6**.

**Standard catalogue** (3,323 test users)

| Model | P@10 | R@10 | MAP@10 | NDCG@10 | Hit@10 | Hit@20 |
|---|---|---|---|---|---|---|
| Popularity | 0.0136 | 0.0977 | 0.0398 | 0.0568 | 0.1240 | 0.1800 |
| Content-Based | 0.0043 | 0.0293 | 0.0101 | 0.0155 | 0.0391 | 0.0635 |
| Item-Based CF | 0.0144 | 0.1013 | 0.0447 | 0.0617 | 0.1270 | 0.1785 |
| **Hybrid (tuned)** | 0.0188 | 0.1339 | 0.0571 | **0.0797** | **0.1685** | 0.2344 |

**Cold-start: 30% new listings** (3,625 test users)

| Model | P@10 | R@10 | MAP@10 | NDCG@10 | Hit@10 | Hit@20 |
|---|---|---|---|---|---|---|
| Popularity | 0.0086 | 0.0586 | 0.0221 | 0.0329 | 0.0803 | 0.1095 |
| Content-Based | 0.0056 | 0.0414 | 0.0136 | 0.0212 | 0.0524 | 0.0819 |
| Item-Based CF | 0.0091 | 0.0631 | 0.0262 | 0.0374 | 0.0839 | 0.1109 |
| **Hybrid (tuned)** | 0.0122 | 0.0831 | 0.0350 | **0.0497** | **0.1109** | 0.1501 |

The hybrid beats every single model in both scenarios. In the standard scenario it gets about
33% more Hit@10 than item-based CF alone.

Popularity is still useful, because shoppers often buy best-sellers. A category-restricted
popularity variant was tested and lowered validation NDCG@10 from 0.0795 to 0.0714, so it
was not used.

Charts: `artifacts/charts/eda.png`, `test_benchmark.png`, `weight_grid.png`.

## About the older `model/` folder

`model/models/selbuy_recommender.joblib` and the SASRec checkpoints were trained on
**synthetic data**: 12 made-up categories, brand names like `aud_brand1`, and 2,999 items. They
do not match the real REES46 files. In that folder's own `results_test.csv`, the SASRec model
also scores below popularity (Hit@10 0.007 vs 0.126). Use this `selbuy_ml/` module for the
project and report instead. SASRec or deep models can be listed as future work (proposal 4.13).

## 4. How Selbuy uses the model

The REES46 product IDs do not exist in Selbuy, so no ID mapping is attempted. What transfers is:
- the **tuned hybrid weights** and **event weights**
- **category-affinity priors** (normalised lift between categories, mapped to Selbuy's
  `CATEGORY_TREE`), learned from about 70k real shoppers

At request time:
- `service/app.py` (FastAPI) scores the **live Selbuy catalogue** with TF-IDF over title,
  description, category, condition, price range, and listing type, plus the category prior.
- The Node backend (`selbuy_backend/services/recommendationService.js`) adds **item-based CF from
  Selbuy's own data** (`interactions`, `user_activities`, cart, wishlist, orders) and popularity.
  It then blends everything with the weights from `GET /model/info`.
- If the FastAPI service is down, the backend still works with its built-in content model and
  default weights.

## 5. Run

```bash
# train (about 5 minutes on a laptop)
cd selbuy_ml/training
pip install -r requirements.txt
python train_evaluate.py --data ../data/rees46_sample.csv.gz --out ../artifacts

# serve
cd ../service
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

Backend `.env`:
```
ML_SERVICE_URL=http://127.0.0.1:8000
# ML_INTERNAL_KEY=some-secret        (optional, set the same value for both services)
# ML_ENABLED=false                   (run without the Python service)
# REC_WEIGHTS=0.3,0.4,0.3            (optional demo override: content,collaborative,popularity)
```

Endpoints:
- `GET /health`
- `GET /model/info`: tuned weights
- `GET /metrics`: offline test metrics
- `POST /recommend/live`
