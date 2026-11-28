(function (global) {
  'use strict';

  const PI = Math.PI;
  const TAU = PI * 2;

  const DIFFICULTIES = {
    easy: {
      id: 'easy',
      label: 'Новичок',
      icon: '🟢',
      desc: 'Спокойные боты: невысокая скорость, неточный прицел, редкие уклонения.',
      spdMult: 0.72,
      maxSpd: 4.55,
      dmgMult: 0.48,
      cdMult: 1.55,
      projMult: 0.60,
      aimJitter: 0.24,
      leadFactor: 0.15,
      dodgeChance: 0.14,
      dodgeCd: 2.6,
      aimEvade: 0.0,
      coverSkill: 0.1,
      flankSkill: 0.18,
      peekSkill: 0.1,
      reactInterval: 0.38
    },
    medium: {
      id: 'medium',
      label: 'Боец',
      icon: '🟡',
      desc: 'Сбалансированные: умеренная скорость, обходят с фланга, берут оружие.',
      spdMult: 0.90,
      maxSpd: 5.55,
      dmgMult: 0.66,
      cdMult: 1.24,
      projMult: 0.72,
      aimJitter: 0.12,
      leadFactor: 0.54,
      dodgeChance: 0.36,
      dodgeCd: 1.75,
      aimEvade: 0.18,
      coverSkill: 0.35,
      flankSkill: 0.55,
      peekSkill: 0.35,
      reactInterval: 0.22
    },
    hard: {
      id: 'hard',
      label: 'Ветеран',
      icon: '🟠',
      desc: 'Агрессивные тактики: скорость на уровне игрока, упреждение и обход с флангов.',
      spdMult: 1.20,
      maxSpd: 6.85,
      dmgMult: 0.80,
      cdMult: 1.06,
      projMult: 0.86,
      aimJitter: 0.048,
      leadFactor: 0.85,
      dodgeChance: 0.62,
      dodgeCd: 1.2,
      aimEvade: 0.50,
      coverSkill: 0.62,
      flankSkill: 0.84,
      peekSkill: 0.62,
      reactInterval: 0.11
    },
    pro: {
      id: 'pro',
      label: 'Мастер',
      icon: '🔴',
      desc: 'Высокая тактика и чуть выше скорость: перехват, фланги и точное упреждение без мгновенной смерти.',
      spdMult: 1.34,
      maxSpd: 7.45,
      dmgMult: 0.86,
      cdMult: 0.98,
      projMult: 0.92,
      aimJitter: 0.036,
      leadFactor: 0.92,
      dodgeChance: 0.72,
      dodgeCd: 1.1,
      aimEvade: 0.58,
      coverSkill: 0.85,
      flankSkill: 1.0,
      peekSkill: 0.85,
      reactInterval: 0.05
    }
  };

  function getDifficulty(id) {
    return DIFFICULTIES[id] || DIFFICULTIES.medium;
  }

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  let _bfsCap = 0;
  let _bfsParent = new Int32Array(0);
  let _bfsVisited = new Uint8Array(0);
  const _bfsQueue = [];
  const _bfsDirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];

  // Построение кратчайшего пути по сетке (BFS) с обходом углов
  function findGridPath(sx, sz, tx, tz, gridW, gridH, isBlockedCell, maxNodes) {
    const toJ = (x) => clamp(Math.floor(x / 2 + gridW / 2), 0, gridW - 1);
    const toI = (z) => clamp(Math.floor((gridH - z) / 2), 0, gridH - 1);
    const cellCenter = (i, j) => [(j - (gridW - 1) / 2) * 2, ((gridH - 1) / 2 - i) * 2];

    const si = toI(sz), sj = toJ(sx);
    let ti = toI(tz), tj = toJ(tx);
    if (si === ti && sj === tj) return null;

    if (isBlockedCell(ti, tj)) {
      let best = null, bd = 99;
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const ni = ti + di, nj = tj + dj;
          if (ni >= 0 && nj >= 0 && ni < gridH && nj < gridW && !isBlockedCell(ni, nj)) {
            const d = Math.hypot(ni - si, nj - sj);
            if (d < bd) { bd = d; best = [ni, nj]; }
          }
        }
      }
      if (!best) return null;
      ti = best[0]; tj = best[1];
    }

    const total = gridW * gridH;
    if (_bfsCap < total) {
      _bfsCap = total;
      _bfsParent = new Int32Array(total);
      _bfsVisited = new Uint8Array(total);
    }
    const parent = _bfsParent;
    const visited = _bfsVisited;
    parent.fill(-1, 0, total);
    visited.fill(0, 0, total);
    const startKey = si * gridW + sj;
    const targetKey = ti * gridW + tj;

    _bfsQueue.length = 1;
    _bfsQueue[0] = startKey;
    visited[startKey] = 1;
    let head = 0;
    let found = false;
    const limit = maxNodes || 540;

    while (head < _bfsQueue.length && head < limit) {
      const cur = _bfsQueue[head++];
      if (cur === targetKey) { found = true; break; }
      const ci = (cur / gridW) | 0;
      const cj = cur % gridW;
      for (let k = 0; k < 8; k++) {
        const di = _bfsDirs[k][0], dj = _bfsDirs[k][1];
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= gridH || nj >= gridW) continue;
        const nk = ni * gridW + nj;
        if (visited[nk] || isBlockedCell(ni, nj)) continue;
        if (di !== 0 && dj !== 0 && (isBlockedCell(ci + di, cj) || isBlockedCell(ci, cj + dj))) continue;
        visited[nk] = 1;
        parent[nk] = cur;
        _bfsQueue.push(nk);
      }
    }

    if (!found) return null;
    const path = [];
    let step = targetKey;
    while (step !== -1 && step !== startKey) {
      const pi = (step / gridW) | 0;
      const pj = step % gridW;
      path.push(cellCenter(pi, pj));
      step = parent[step];
    }
    path.reverse();
    return path;
  }

  // Поиск ближайшего укрытия для перебежки стрелка между выстрелами (без ухода далеко от боя)
  function findPeekCoverPoint(b, player, hitsSolid, hasLosBetween) {
    const baseAng = Math.atan2(b.x - player.x, b.z - player.z);
    let bestPt = null;
    let bestScore = -1e9;
    const radii = [1.8, 3.0];
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      for (let ai = 0; ai < 8; ai++) {
        const a = baseAng + ((ai / 8) - 0.5) * PI;
        const cx = b.x + Math.sin(a) * r;
        const cz = b.z + Math.cos(a) * r;
        if (hitsSolid(cx, cz, 0.58)) continue;
        if (hasLosBetween(cx, cz, player.x, player.z)) continue;
        const distPlayer = Math.hypot(cx - player.x, cz - player.z);
        if (distPlayer < 5.0 || distPlayer > 14.0) continue;
        const distBot = Math.hypot(cx - b.x, cz - b.z);
        const score = 4.5 - distBot;
        if (score > bestScore) {
          bestScore = score;
          bestPt = [cx, cz];
        }
      }
    }
    return bestPt;
  }

  // Основной тактический мозг бота
  function evaluate(ctx) {
    const b = ctx.bot;
    const dt = ctx.dt;
    const player = ctx.player;
    const diff = getDifficulty(ctx.diffId);
    const wObj = ctx.wObj;
    const isRanged = ctx.isRanged;
    const d = ctx.dist;
    const dx = ctx.dx;
    const dz = ctx.dz;
    const los = ctx.los;

    if (!b.aiInit) {
      b.aiInit = true;
      b.aiState = 'engage';
      b.aiReactT = Math.random() * diff.reactInterval;
      b.aiPathT = Math.random() * 0.25;
      b.aiPath = null;
      b.aiPathIdx = 0;
      b.aiCoverPt = null;
      b.aiCoverT = 0;
      b.aiFeintDir = Math.random() < 0.5 ? 1 : -1;
      b.aiFeintT = 0.45 + Math.random() * 0.85;
      b.aiAimErr = (Math.random() - 0.5) * 2 * diff.aimJitter;
      b.aiNoiseT = 0.2 + Math.random() * 0.35;
      b.aiRole = Math.random() < 0.5 ? 'flanker' : 'pressure';
      b.aiSlotId = Math.floor(Math.random() * 100000);
    }

    b.aiReactT -= dt;
    b.aiPathT -= dt;
    b.aiFeintT -= dt;
    b.aiNoiseT -= dt;
    if (b.aiCoverT > 0) b.aiCoverT -= dt;

    if (b.aiFeintT <= 0) {
      b.aiFeintDir *= -1;
      b.aiFeintT = 0.42 + Math.random() * 0.75;
    }
    if (b.aiNoiseT <= 0) {
      b.aiAimErr = (Math.random() - 0.5) * 2 * diff.aimJitter;
      b.aiNoiseT = 0.2 + Math.random() * 0.3;
    }

    // 1. Предсказание цели и перехват вектора движения цели
    const pvx = ctx.playerVx || 0;
    const pvz = ctx.playerVz || 0;
    const projSpeed = (wObj && wObj.speed) ? Math.min(25, wObj.speed * diff.projMult) : 16;
    const leadT = isRanged
      ? clamp((d / projSpeed) * diff.leadFactor, 0, 0.95)
      : clamp((d / 8.5) * 0.48 * diff.leadFactor, 0, 0.45);
    const predX = player.x + pvx * leadT;
    const predZ = player.z + pvz * leadT;

    const rawAimAng = Math.atan2(predX - b.x, predZ - b.z) + b.aiAimErr;
    const aimX = b.x + Math.sin(rawAimAng) * Math.max(2, d);
    const aimZ = b.z + Math.cos(rawAimAng) * Math.max(2, d);

    // 2. Уход с линии прицела цели (диагональный рывок вперёд/вбок)
    let underPlayerAim = false;
    if (los && d < 14 && diff.aimEvade > 0.08) {
      const pFwdX = Math.sin(player.heading || 0);
      const pFwdZ = Math.cos(player.heading || 0);
      const toBotX = (b.x - player.x) / Math.max(0.1, d);
      const toBotZ = (b.z - player.z) / Math.max(0.1, d);
      const aimDot = pFwdX * toBotX + pFwdZ * toBotZ;
      if (aimDot > 0.935) {
        underPlayerAim = true;
        if (b.dodgeCd <= 0 && b.wind <= 0 && Math.random() < diff.aimEvade * dt * 8.5) {
          b.dodgeT = 0.17 + 0.05 * diff.flankSkill;
          b.dodgeCd = diff.dodgeCd;
          const cross = pFwdX * toBotZ - pFwdZ * toBotX;
          b.dodgeDir = cross >= 0 ? 1 : -1;
        }
      }
    }

    // 3. Командный учёт союзников: распределение фланговых слотов и вектор отталкивания от толпы
    let frontAllies = 0;
    let slotIdx = 0;
    let slotTotal = 1;
    let allyRepX = 0;
    let allyRepZ = 0;
    const mySlotId = b.aiSlotId || 0;
    const bots = ctx.bots || [];
    for (let i = 0; i < bots.length; i++) {
      const o = bots[i];
      if (o === b || o.dead || o.boss) continue;
      const sameTeam = b.team !== undefined && o.team !== undefined && o.team === b.team;
      const sepDx = b.x - o.x;
      const sepDz = b.z - o.z;
      const sepD = Math.hypot(sepDx, sepDz);
      const sepRadius = sameTeam ? 3.25 : 1.75;
      if (sepD < sepRadius) {
        const pushW = sameTeam ? (1 - sepD / sepRadius) * 2.6 : (1 - sepD / sepRadius) * 1.1;
        if (sepD > 0.02) {
          allyRepX += (sepDx / sepD) * pushW;
          allyRepZ += (sepDz / sepD) * pushW;
        } else {
          const fallbackAng = ((mySlotId % 8) / 8) * TAU;
          allyRepX += Math.sin(fallbackAng) * pushW;
          allyRepZ += Math.cos(fallbackAng) * pushW;
        }
      }
      if (!sameTeam) continue;
      const od = Math.hypot(player.x - o.x, player.z - o.z);
      if (od < d + 1.0 && od < 8.5) frontAllies++;
      if (od < 11.5 && (o.combatTgt === player || od < d + 2.5)) {
        slotTotal++;
        const oId = o.aiSlotId || i;
        if (oId < mySlotId || (oId === mySlotId && i < bots.indexOf(b))) slotIdx++;
      }
    }

    // Уникальный угол захода для каждого союзника вокруг цели (0, +1.05, -1.05, +2.05, -2.05 рад)
    const flankOffsets = [0, 1.05, -1.05, 2.05, -2.05, 2.85];
    const flankAngle = flankOffsets[slotIdx % flankOffsets.length] * (slotTotal > 1 ? 1 : 0);
    const dirToTgtX = dx / Math.max(0.1, d);
    const dirToTgtZ = dz / Math.max(0.1, d);

    let moveTx = los ? predX : (b.lastPx ?? player.x);
    let moveTz = los ? predZ : (b.lastPz ?? player.z);
    let spdMult = diff.spdMult;
    const holdFire = false;
    let stateName = 'engage';

    const reach = wObj ? Math.max(2.35, wObj.range * 0.96) : 2.35;

    if (los) {
      if (isRanged) {
        // Дальний бой: оптимальная огневая дистанция, плотный стрейф-дуэль и короткий пик при долгом откате
        const idealMin = Math.min(4.6, (wObj.range || 10) * 0.36);
        const idealMax = Math.min(11.5, (wObj.range || 10) * 0.85);
        const perpX = (-dz / d) * b.aiFeintDir;
        const perpZ = (dx / d) * b.aiFeintDir;

        const canQuickPeek = b.atkCd > 0.42 && d > 5.5 && d < 12.5 && diff.peekSkill > 0.6;
        if (canQuickPeek) {
          if (!b.aiCoverPt || b.aiCoverT <= 0) {
            const pt = findPeekCoverPoint(b, player, ctx.hitsSolid, ctx.hasLosBetween);
            if (pt) {
              b.aiCoverPt = pt;
              b.aiCoverT = 0.34;
            }
          }
          if (b.aiCoverPt && b.aiCoverT > 0) {
            stateName = 'peek_cover';
            moveTx = b.aiCoverPt[0] + allyRepX * 0.8;
            moveTz = b.aiCoverPt[1] + allyRepZ * 0.8;
            spdMult *= 1.08;
            b.aiState = stateName;
            return {
              tx: moveTx, tz: moveTz, aimX, aimZ, spdMult,
              dmgMult: diff.dmgMult, cdMult: diff.cdMult, projMult: diff.projMult,
              dodgeChance: diff.dodgeChance, dodgeCd: diff.dodgeCd,
              holdFire: false, stateName, forceMove: true
            };
          }
        }

        // Распределяем стрелков по дуге сектора, чтобы они вели перекрёстный огонь, а не стояли друг в друге
        const arcR = clamp(d, idealMin + 0.6, idealMax - 0.5);
        const tgtFromBotAng = Math.atan2(b.x - player.x, b.z - player.z);
        const slotSpread = slotTotal > 1 ? (((slotIdx % 2 === 0 ? 1 : -1) * Math.ceil(slotIdx / 2)) * 0.42) : 0;
        const desiredPosAng = tgtFromBotAng + slotSpread;
        const arcX = player.x + Math.sin(desiredPosAng) * arcR;
        const arcZ = player.z + Math.cos(desiredPosAng) * arcR;

        if (d < idealMin) {
          stateName = 'kite_strafe';
          moveTx = b.x - dirToTgtX * 1.9 + perpX * 3.4 + allyRepX * 1.4;
          moveTz = b.z - dirToTgtZ * 1.9 + perpZ * 3.4 + allyRepZ * 1.4;
          spdMult *= 1.08;
        } else if (d > idealMax) {
          stateName = 'close_range';
          moveTx = predX + (arcX - predX) * 0.35 + perpX * 1.3 + allyRepX * 1.2;
          moveTz = predZ + (arcZ - predZ) * 0.35 + perpZ * 1.3 + allyRepZ * 1.2;
          spdMult *= 1.08;
        } else {
          stateName = underPlayerAim ? 'evade_strafe' : 'strafe_duel';
          moveTx = b.x + perpX * 3.2 + (arcX - b.x) * 0.45 + dirToTgtX * 0.4 + allyRepX * 1.5;
          moveTz = b.z + perpZ * 3.2 + (arcZ - b.z) * 0.45 + dirToTgtZ * 0.4 + allyRepZ * 1.5;
          spdMult *= 1.06;
        }
      } else {
        // Ближний бой: держим рабочую дуэльную дистанцию (~1.45-2.0м), окружаем цель по фланговым слотам и не слипаемся
        const perpX = (-dz / d) * b.aiFeintDir;
        const perpZ = (dx / d) * b.aiFeintDir;
        const duelDist = clamp(reach * 0.72, 1.45, 1.85);
        const baseBackAng = Math.atan2(b.x - predX, b.z - predZ);
        const ringAng = baseBackAng + flankAngle * 0.55;
        const slotPtX = predX + Math.sin(ringAng) * duelDist;
        const slotPtZ = predZ + Math.cos(ringAng) * duelDist;

        if (d < 1.32) {
          // Слишком близко — уходим в сторону на дугу удара, чтобы боты не застревали друг в друге
          stateName = 'melee_circle';
          moveTx = b.x + perpX * 2.2 - dirToTgtX * 0.95 + allyRepX * 1.4;
          moveTz = b.z + perpZ * 2.2 - dirToTgtZ * 0.95 + allyRepZ * 1.4;
          spdMult *= 1.08;
        } else if (d <= reach + 1.4) {
          stateName = 'melee_press';
          if (slotIdx > 0 && slotTotal > 1) {
            moveTx = slotPtX + perpX * 0.45 + allyRepX * 1.1;
            moveTz = slotPtZ + perpZ * 0.45 + allyRepZ * 1.1;
          } else {
            const sideAmt = b.atkCd > 0.18 ? 1.1 : 0.35;
            moveTx = predX - dirToTgtX * 1.1 + perpX * sideAmt + allyRepX * 1.0;
            moveTz = predZ - dirToTgtZ * 1.1 + perpZ * sideAmt + allyRepZ * 1.0;
          }
          spdMult *= 1.14;
        } else if ((b.aiRole === 'flanker' || frontAllies >= 1 || slotIdx > 0) && d > 3.6 && d < 15 && diff.flankSkill > 0.35) {
          // Фланговый обход с разнесением левого/правого крыла по слоту
          stateName = 'flank_pincer';
          const sideSign = slotIdx > 0 ? (slotIdx % 2 === 1 ? 1 : -1) : ((mySlotId % 2 === 0) ? 1 : -1);
          const pSideX = (-dz / d) * sideSign;
          const pSideZ = (dx / d) * sideSign;
          const lat = clamp(d * 0.24, 1.25, 2.8) * Math.max(0.65, diff.flankSkill);
          moveTx = predX + pSideX * lat + allyRepX * 1.35;
          moveTz = predZ + pSideZ * lat + allyRepZ * 1.35;
          spdMult *= 1.14;
        } else {
          stateName = 'melee_rush';
          const zig = underPlayerAim ? 1.05 : 0.38;
          moveTx = predX + perpX * zig + allyRepX * 1.25;
          moveTz = predZ + perpZ * zig + allyRepZ * 1.25;
          spdMult *= 1.14;
        }
      }
    } else {
      // Поиск кратчайшего пути BFS до цели за стенами с разнесением полосы для союзников
      stateName = 'hunt_path';
      if (b.aiPathT <= 0 || !b.aiPath || !b.aiPath.length) {
        b.aiPathT = 0.24 + Math.random() * 0.12;
        b.aiPath = findGridPath(b.x, b.z, moveTx, moveTz, ctx.gridW, ctx.gridH, ctx.isBlockedCell, 540);
        b.aiPathIdx = 0;
      }
      if (b.aiPath && b.aiPath.length) {
        while (b.aiPathIdx < b.aiPath.length - 1 && Math.hypot(b.aiPath[b.aiPathIdx][0] - b.x, b.aiPath[b.aiPathIdx][1] - b.z) < 1.2) {
          b.aiPathIdx++;
        }
        const wp = b.aiPath[b.aiPathIdx];
        if (wp) {
          const laneSign = (mySlotId % 3) - 1;
          const wdx = wp[0] - b.x, wdz = wp[1] - b.z, wd = Math.hypot(wdx, wdz) || 1;
          const offX = (-wdz / wd) * laneSign * 0.42 + allyRepX * 0.7;
          const offZ = (wdx / wd) * laneSign * 0.42 + allyRepZ * 0.7;
          const candX = wp[0] + offX, candZ = wp[1] + offZ;
          if (!ctx.hitsSolid || !ctx.hitsSolid(candX, candZ, 0.56)) {
            moveTx = candX;
            moveTz = candZ;
          } else {
            moveTx = wp[0];
            moveTz = wp[1];
          }
        }
      } else {
        moveTx += allyRepX * 0.9;
        moveTz += allyRepZ * 0.9;
      }
      spdMult *= 1.12;
    }

    b.aiState = stateName;
    return {
      tx: moveTx,
      tz: moveTz,
      aimX,
      aimZ,
      spdMult,
      dmgMult: diff.dmgMult,
      cdMult: diff.cdMult,
      projMult: diff.projMult,
      dodgeChance: diff.dodgeChance,
      dodgeCd: diff.dodgeCd,
      holdFire,
      stateName,
      forceMove: true
    };
  }

  global.ArenaBotAI = {
    DIFFICULTIES,
    getDifficulty,
    findGridPath,
    evaluate
  };
})(typeof window !== 'undefined' ? window : globalThis);
