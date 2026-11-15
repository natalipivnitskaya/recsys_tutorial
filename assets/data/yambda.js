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
  baselines: [
    { method: "ALS (TF-IDF)", recall: 0.0975, coverage: 0.1673 },
    { method: "Favourite artists", recall: 0.0641, coverage: 0.6073 },
    { method: "TopPop", recall: 0.0308, coverage: 0.0006 },
  ],
};
