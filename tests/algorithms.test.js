'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    YOLOv8Nano,
    DecisionTree,
    RandomForestClassifier,
    RFRegressorTree,
    RandomForestRegressor,
    AStarPathfinder,
    WedgePredictionModel
} = require('../algorithms.js');

const { KnullZoneAlgorithm } = require('../Knull Zone Algorithm/knull_zone_algorithm.js');

const approx = (actual, expected, eps = 1e-9) =>
    assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ≈ ${expected}`);

test('module exports every algorithm for Node without a window global', () => {
    assert.equal(typeof window, 'undefined');
    for (const Exported of [
        YOLOv8Nano, DecisionTree, RandomForestClassifier, RFRegressorTree,
        RandomForestRegressor, AStarPathfinder, WedgePredictionModel
    ]) {
        assert.equal(typeof Exported, 'function');
    }
});

test('WedgePredictionModel matches the documented reference scenarios', () => {
    const model = new WedgePredictionModel();
    const scenarios = [
        { tunnelWidth: 100, tunnelHeight: 80, slope: 5, score: 3, passable: true,
          components: { widthRisk: 0, heightRisk: 0, slopeRisk: 5, convergenceRisk: 0 } },
        { tunnelWidth: 55, tunnelHeight: 40, slope: 25, score: 35, passable: true,
          components: { widthRisk: 37, heightRisk: 0, slopeRisk: 55, convergenceRisk: 0 } },
        { tunnelWidth: 42, tunnelHeight: 24, slope: 70, score: 76, passable: false,
          components: { widthRisk: 73, heightRisk: 76, slopeRisk: 100, convergenceRisk: 24 } },
        { tunnelWidth: 38, tunnelHeight: 22, slope: 85, score: 85, passable: false,
          components: { widthRisk: 84, heightRisk: 89, slopeRisk: 100, convergenceRisk: 51 } },
        { tunnelWidth: 120, tunnelHeight: 100, slope: 0, score: 0, passable: true,
          components: { widthRisk: 0, heightRisk: 0, slopeRisk: 0, convergenceRisk: 0 } },
        { tunnelWidth: 60, tunnelHeight: 45, slope: -30, score: 34, passable: true,
          components: { widthRisk: 23, heightRisk: 0, slopeRisk: 71, convergenceRisk: 0 } }
    ];

    for (const s of scenarios) {
        const result = model.predict({
            tunnelWidth: s.tunnelWidth,
            tunnelHeight: s.tunnelHeight,
            slope: s.slope
        });
        assert.equal(result.score, s.score);
        assert.equal(result.passable, s.passable);
        assert.deepEqual(result.components, s.components);
        assert.equal(result.slopeAngle, Math.abs(s.slope));
    }
});

test('WedgePredictionModel stays in parity with the standalone KnullZoneAlgorithm', () => {
    const dashboard = new WedgePredictionModel();
    const standalone = new KnullZoneAlgorithm();
    const samples = [
        [80, 60, 10], [50, 30, 45], [41, 23, 72], [30, 18, -60], [200, 150, 90]
    ];
    for (const [w, h, slope] of samples) {
        const a = dashboard.predict({ tunnelWidth: w, tunnelHeight: h, slope });
        const b = standalone.predict({ tunnelWidth: w, tunnelHeight: h, slope });
        assert.equal(a.score, b.score);
        assert.equal(a.passable, b.passable);
        assert.equal(a.slopeAngle, b.slopeAngle);
        assert.deepEqual(a.components, {
            widthRisk: b.components.widthRisk,
            heightRisk: b.components.heightRisk,
            slopeRisk: b.components.slopeRisk,
            convergenceRisk: b.components.convergenceRisk
        });
        assert.equal(a.clearance.widthClearance, b.clearance.widthClearance);
        assert.equal(a.clearance.heightClearance, b.clearance.heightClearance);
    }
});

test('DecisionTree produces a normalized three-class distribution', () => {
    const tree = new DecisionTree(1, 3);
    const probs = tree.predict({ width: 0.4, height: 0.5, slope: 0.2 });
    for (const key of ['safe', 'caution', 'danger']) {
        assert.ok(probs[key] >= 0 && probs[key] <= 1);
    }
    approx(probs.safe + probs.caution + probs.danger, 1, 1e-12);
});

test('RandomForestClassifier returns normalized probabilities and matching votes', () => {
    const forest = new RandomForestClassifier(17);
    const result = forest.predict({
        width: 55,
        height: 40,
        slope: 25,
        airQuality: 18,
        rockStability: 0.7,
        waterLevel: 0.1
    });
    const p = result.probabilities;
    approx(p.safe + p.caution + p.danger, 1, 1e-9);
    for (const key of ['safe', 'caution', 'danger']) {
        assert.ok(p[key] >= 0 && p[key] <= 1);
    }
    assert.equal(result.treeVotes.length, 17);
    const best = p.danger >= p.safe && p.danger >= p.caution ? 'DANGER'
        : p.caution >= p.safe ? 'CAUTION' : 'SAFE';
    assert.equal(result.predicted, best);
});

test('RandomForestRegressor returns a bounded prediction with a consistent interval', () => {
    const forest = new RandomForestRegressor(25);
    const result = forest.predict({ width: 60, height: 45, wedgeRisk: 40, slope: 20 });
    assert.equal(result.treePredictions.length, 25);
    assert.ok(result.prediction >= 2 && result.prediction <= 95);
    assert.ok(result.lowerBound >= 0 && result.lowerBound <= result.upperBound);
    assert.ok(result.upperBound <= 100);
    assert.ok(result.std >= 0);
});

test('RFRegressorTree stays within 0..100', () => {
    for (let i = 0; i < 20; i++) {
        const tree = new RFRegressorTree(i);
        const value = tree.predict({ width: 0.5, height: 0.4, wedgeRisk: 0.3, slope: 0.2 });
        assert.ok(value >= 0 && value <= 100);
    }
});

test('YOLOv8Nano NMS keeps the highest-scoring box and suppresses overlaps', () => {
    const yolo = new YOLOv8Nano();
    const boxes = [
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 5, y: 0, w: 10, h: 10 },
        { x: 50, y: 50, w: 10, h: 10 }
    ];
    const keep = yolo.nms(boxes, [0.8, 0.9, 0.7], 0.2);
    assert.deepEqual(keep, [1, 2]);
    approx(yolo.computeIoU(boxes[0], boxes[0]), 1, 1e-5);
    assert.equal(yolo.computeIoU(boxes[0], boxes[2]), 0);
});

test('YOLOv8Nano detect returns a best person detection deterministically', () => {
    const yolo = new YOLOv8Nano();
    const originalRandom = Math.random;
    Math.random = () => 0.5;
    try {
        yolo.loadModel();
        const result = yolo.detect({
            thermalSignature: 1,
            distance: 10,
            passageWidth: 50,
            victimPresent: true,
            victimX: 100,
            victimY: 60
        });
        assert.equal(yolo.modelLoaded, true);
        assert.ok(Array.isArray(result.detections));
        const best = yolo.getBestPersonDetection();
        assert.ok(best);
        assert.equal(best.class, 'person');
        assert.ok(best.confidence > 0 && best.confidence <= 1);
        assert.ok(Number.isFinite(yolo.inferenceTime));
    } finally {
        Math.random = originalRandom;
    }
});

test('AStarPathfinder finds a route through an open generated grid', () => {
    const astar = new AStarPathfinder();
    const cave = Array.from({ length: 12 }, () => ({ top: -50, bottom: 50, hazard: 0 }));
    const grid = astar.buildGrid(cave, 5, 6);
    assert.equal(grid.length, 5);
    assert.equal(grid[0].length, 6);

    const path = astar.findPath(2, 0, 2, 5);
    assert.ok(path.length > 0);
    assert.deepEqual(path[0], { r: 2, c: 0 });
    assert.deepEqual(path[path.length - 1], { r: 2, c: 5 });
    for (let i = 1; i < path.length; i++) {
        const dr = Math.abs(path[i].r - path[i - 1].r);
        const dc = Math.abs(path[i].c - path[i - 1].c);
        assert.ok(dr <= 1 && dc <= 1 && dr + dc > 0);
        assert.equal(astar.grid[path[i].r][path[i].c].walkable, true);
    }
    assert.ok(astar.explored.length > 0);
});

test('AStarPathfinder rejects invalid or blocked start/end points', () => {
    const astar = new AStarPathfinder();
    const cave = [{ top: -20, bottom: 20, hazard: 0 }];
    astar.buildGrid(cave, 5, 5);
    assert.deepEqual(astar.findPath(-1, 0, 2, 2), []);
    assert.deepEqual(astar.findPath(2, 2, 99, 99), []);
    assert.deepEqual(astar.findPath(0, 0, 2, 2), []); // row 0 is outside the passage
});

test('RandomForestClassifier preserves explicit zero values and clamps inputs', () => {
    const originalPredict = DecisionTree.prototype.predict;
    let captured = null;
    DecisionTree.prototype.predict = function (features) {
        captured = features;
        return { safe: 1, caution: 0, danger: 0 };
    };
    try {
        const forest = new RandomForestClassifier(3);

        forest.predict({ width: 0, height: 0, slope: 0, airQuality: 0, rockStability: 0, waterLevel: 0 });
        assert.equal(captured.rockStability, 0);
        assert.equal(captured.waterLevel, 0);
        assert.equal(captured.width, 0);

        forest.predict({ width: -50, height: 9999, slope: -999, airQuality: 999, rockStability: 2, waterLevel: -1 });
        assert.equal(captured.width, 0);
        assert.equal(captured.height, 1);
        assert.equal(captured.slope, 1);
        assert.equal(captured.airQuality, 1);
        assert.equal(captured.rockStability, 1);
        assert.equal(captured.waterLevel, 0);

        const fallback = forest.predict({});
        assert.equal(captured.rockStability, 0.5);
        assert.equal(captured.waterLevel, 0.1);
        assert.ok(Object.values(fallback.probabilities).every(Number.isFinite));

        const nanResult = forest.predict({ width: NaN, height: Infinity, rockStability: NaN, waterLevel: undefined });
        assert.equal(captured.width, 0);
        assert.equal(captured.height, 0);
        assert.equal(captured.rockStability, 0.5);
        assert.equal(captured.waterLevel, 0.1);
        assert.ok(Object.values(nanResult.probabilities).every(Number.isFinite));
    } finally {
        DecisionTree.prototype.predict = originalPredict;
    }
});

test('RandomForestClassifier and Regressor reject invalid tree counts', () => {
    for (const bad of [0, -3, 1.5, NaN]) {
        assert.throws(() => new RandomForestClassifier(bad), RangeError);
        assert.throws(() => new RandomForestRegressor(bad), RangeError);
    }
});

test('RandomForestRegressor bounds always contain the clamped prediction', () => {
    const low = new RandomForestRegressor(2);
    low.trees = [{ predict: () => 0 }, { predict: () => 0 }];
    const lowResult = low.predict({ width: 60, height: 40, wedgeRisk: 50, slope: 20 });
    assert.equal(lowResult.prediction, 2);
    assert.ok(lowResult.lowerBound <= lowResult.prediction);
    assert.ok(lowResult.upperBound >= lowResult.prediction);

    const high = new RandomForestRegressor(2);
    high.trees = [{ predict: () => 100 }, { predict: () => 100 }];
    const highResult = high.predict({ width: 60, height: 40, wedgeRisk: 50, slope: 20 });
    assert.equal(highResult.prediction, 95);
    assert.ok(highResult.lowerBound <= highResult.prediction);
    assert.ok(highResult.upperBound >= highResult.prediction);

    const forest = new RandomForestRegressor(15);
    for (const inputs of [
        {},
        { width: NaN, height: Infinity, wedgeRisk: undefined, slope: 'x' },
        { width: 9999, height: -5, wedgeRisk: 500, slope: -180 }
    ]) {
        const result = forest.predict(inputs);
        assert.ok(Number.isFinite(result.prediction));
        assert.ok(result.lowerBound <= result.prediction && result.prediction <= result.upperBound);
        assert.ok(result.lowerBound >= 0 && result.upperBound <= 100);
    }
});

test('AStarPathfinder handles empty cave data and validates grid dimensions', () => {
    const astar = new AStarPathfinder();
    const grid = astar.buildGrid([], 3, 4);
    assert.equal(grid.length, 3);
    assert.ok(grid.every(row => row.length === 4));
    assert.ok(grid.flat().every(cell => !cell.walkable && cell.cost === Infinity));
    assert.deepEqual(astar.findPath(0, 0, 2, 3), []);

    assert.throws(() => astar.buildGrid([], 0, 4), RangeError);
    assert.throws(() => astar.buildGrid([], 3, -1), RangeError);
    assert.throws(() => astar.buildGrid([], 2.5, 4), RangeError);
});

test('AStarPathfinder does not squeeze diagonally between two walls', () => {
    const astar = new AStarPathfinder();
    const makeCell = (r, c, walkable) => ({
        r, c, walkable, cost: walkable ? 1 : Infinity, hazard: 0,
        g: Infinity, h: 0, f: Infinity, parent: null, inOpen: false, inClosed: false
    });
    astar.rows = 3;
    astar.cols = 3;
    const walls = new Set(['0,1', '1,0']);
    astar.grid = [0, 1, 2].map(r =>
        [0, 1, 2].map(c => makeCell(r, c, !walls.has(`${r},${c}`)))
    );

    // Only diagonal (0,0) -> (1,1) exists, but both orthogonal side cells are walls.
    assert.deepEqual(astar.findPath(0, 0, 1, 1), []);

    // With one orthogonal side open, the diagonal is allowed.
    astar.grid[1][0].walkable = true;
    astar.grid[1][0].cost = 1;
    const path = astar.findPath(0, 0, 1, 1);
    assert.equal(path.length, 2);
    assert.deepEqual(path[0], { r: 0, c: 0 });
    assert.deepEqual(path[1], { r: 1, c: 1 });
});
