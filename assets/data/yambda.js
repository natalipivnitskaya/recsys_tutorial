// Measured results from the Yambda experiments (github.com/natalipivnitskaya/yambda-recsys, results/*.csv).
// Retrieval: likes from Yambda-500M, last 7 days as test, metrics @100.
window.YAMBDA = {
  twoTower: [
    { method: "In-batch + logQ", key: "inbatch-logq", hitrate: 0.3330, recall: 0.1084, ndcg: 0.0394, coverage: 0.4336 },
    { method: "Sampled softmax, uniform", key: "uniform", hitrate: 0.3271, recall: 0.1046, ndcg: 0.0381, coverage: 0.4305 },
    { method: "Full softmax", key: "full", hitrate: 0.3155, recall: 0.0991, ndcg: 0.0359, coverage: 0.5550 },
    { method: "In-batch + uniform (mixed)", key: "mixed", hitrate: 0.2901, recall: 0.0880, ndcg: 0.0324, coverage: 0.5058 },
    { method: "BPR, uniform", key: "bpr", hitrate: 0.2274, recall: 0.0631, ndcg: 0.0218, coverage: 0.1412 },
    { method: "In-batch, no correction", key: "inbatch", hitrate: 0.2081, recall: 0.0564, ndcg: 0.0202, coverage: 0.7265 },
    { method: "BCE, uniform", key: "bce", hitrate: 0.1955, recall: 0.0514, ndcg: 0.0178, coverage: 0.2100 },
  ],
  classic: [
    { method: "ALS (TF-IDF)", key: "als-tfidf", hitrate: 0.3053, recall: 0.0975, ndcg: 0.0358, coverage: 0.1673 },
    { method: "ALS (raw counts)", key: "als-raw", hitrate: 0.2671, recall: 0.0811, ndcg: 0.0299, coverage: 0.0678 },
    { method: "Item CF (TF-IDF)", key: "cf-tfidf", hitrate: 0.2583, recall: 0.0806, ndcg: 0.0320, coverage: 0.7019 },
    { method: "Favourite artists", key: "artists", hitrate: 0.2268, recall: 0.0641, ndcg: 0.0244, coverage: 0.6073 },
    { method: "Item CF (raw counts)", key: "cf-raw", hitrate: 0.1756, recall: 0.0538, ndcg: 0.0226, coverage: 0.6200 },
    { method: "Item2Vec", key: "item2vec", hitrate: 0.1881, recall: 0.0465, ndcg: 0.0175, coverage: 0.7537 },
    { method: "TopPop", key: "toppop", hitrate: 0.1124, recall: 0.0308, ndcg: 0.0111, coverage: 0.0006 },
    { method: "Content similarity", key: "content", hitrate: 0.1285, recall: 0.0307, ndcg: 0.0110, coverage: 0.9136 },
  ],
  sequential: [
    { method: "Transformer + semantic IDs", key: "sid", hitrate: 0.3710, recall: 0.1284, ndcg: 0.0479, coverage: 0.3957 },
    { method: "Transformer (20 ep)", key: "transformer", hitrate: 0.3532, recall: 0.1222, ndcg: 0.0458, coverage: 0.3577 },
    { method: "Generative retrieval", key: "generative", hitrate: 0.2088, recall: 0.0581, ndcg: 0.0218, coverage: 0.1671 },
  ],
  // Ranking: Yambda-50M listens, pairwise accuracy on neighbouring listens (random = 0.5).
  ranking: [
    { method: "DCN-v2 mixture, multi-task", key: "mt", like: 0.5443, full: 0.5967 },
    { method: "Multi-task, joint score", key: "mt-joint", like: 0.5388, full: 0.4915 },
    { method: "DCN-v2 + MLP", key: "dcn", like: 0.4845, full: 0.5980 },
    { method: "DCN-v2 mixture + MLP", key: "dcn-mix", like: 0.4820, full: 0.5979 },
    { method: "Concat + MLP", key: "mlp", like: 0.4835, full: 0.5969 },
    { method: "CatBoost", key: "catboost", like: 0.4873, full: 0.5884 },
    { method: "Popularity", key: "popularity", like: 0.4876, full: 0.5247 },
    { method: "Random", key: "random", like: 0.4998, full: 0.4999 },
  ],
};
