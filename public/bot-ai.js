(function (global) {
  'use strict';

  const PI = Math.PI;
  const TAU = PI * 2;

  const DIFFICULTIES = {
    easy: {
      id: 'easy',
      label: 'Новичок',
      icon: '🟢',
      desc: 'Спокойные боты: неточный прицел, редкие уклонения, слабый напор.',
      spdMult: 0.84,
      dmgMult: 0.75,
      cdMult: 1.28,
      aimJitter: 0.24,
      leadFactor: 0.15,
      dodgeChance: 0.25,
      dodgeCd: 2.1,
      aimEvade: 0.0,
      retreatHp: 0.18,
      coverSkill: 0.15,
      flankSkill: 0.2,
      peekSkill: 0.15,
      reactInterval: 0.36
    },
    medium: {
      id: 'medium',
      label: 'Боец',
      icon: '🟡',
      desc: 'Сбалансированные: обходят с фланга, берут оружие, прячутся при ранении.',
      spdMult: 0.98,
      dmgMult: 1.0,
      cdMult: 1.05,
      aimJitter: 0.12,
      leadFactor: 0.52,
      dodgeChance: 0.58,
      dodgeCd: 1.45,
      aimEvade: 0.35,
      retreatHp: 0.3,
      coverSkill: 0.5,
      flankSkill: 0.55,
      peekSkill: 0.5,
      reactInterval: 0.22
    },
    hard: {
      id: 'hard',
      label: 'Ветеран',
      icon: '🟠',
      desc: 'Умные: стреляют на упреждение, играют от стен, окружают игрока.',
      spdMult: 1.08,
      dmgMult: 1.18,
      cdMult: 0.92,
      aimJitter: 0.055,
      leadFactor: 0.85,
      dodgeChance: 0.84,
      dodgeCd: 1.05,
      aimEvade: 0.68,
      retreatHp: 0.38,
      coverSkill: 0.82,
      flankSkill: 0.85,
      peekSkill: 0.82,
      reactInterval: 0.12
    },
    pro: {
      id: 'pro',
      label: 'Мастер',
      icon: '🔴',
      desc: 'Максимум реакции: заходят в спину, уходят с прицела, играют как люди.',
      spdMult: 1.16,
      dmgMult: 1.32,
      cdMult: 0.84,
      aimJitter: 0.02,
      leadFactor: 1.0,
      dodgeChance: 0.96,
      dodgeCd: 0.8,
      aimEvade: 0.92,
      retreatHp: 0.44,
      coverSkill: 0.96,
      flankSkill: 1.0,
      peekSkill: 0.95,
      reactInterval: 0.06
    }
  };

  function getDifficulty(id) {
    return DIFFICULTIES[id] || DIFFICULTIES.medium;
  }

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function normAng(a) {
    while (a > PI) a -= TAU;
    while (a < -PI) a += TAU;
    return a;
  }

  // Построение кратчайшего пути по сетке (BFS) с кэшированием по тикам
  function findGridPath(sx, sz, tx, tz, gridW, gridH, isBlockedCell, maxNodes) {
    const toJ = (x) => clamp(Math.floor(x / 2 + gridW / 2), 0, gridW - 1);
    const toI = (z) => clamp(Math.floor((gridH - z) / 2), 0, gridH - 1);
    const cellCenter = (i, j) => [(j - (gridW - 1) / 2) * 2, ((gridH - 1) / 2 - i) * 2];

    const si = toI(sz), sj = toJ(sx);
    let ti = toI(tz), tj = toJ(tx);
    if (si === ti && sj === tj) return null;

    if (isBlockedCell(ti, tj)) {
      // Находим ближайшую свободную соседнюю клетку к цели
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
    const parent = new Int32Array(total);
    parent.fill(-1);
    const visited = new Uint8Array(total);
    const startKey = si * gridW + sj;
    const targetKey = ti * gridW + tj;

    const queue = [startKey];
    visited[startKey] = 1;
    let head = 0;
    let found = false;
    const limit = maxNodes || 420;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];

    while (head < queue.length && head < limit) {
      const cur = queue[head++];
      if (cur === targetKey) { found = true; break; }
      const ci = (cur / gridW) | 0;
      const cj = cur % gridW;
      for (let k = 0; k < dirs.length; k++) {
        const di = dirs[k][0], dj = dirs[k][1];
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= gridH || nj >= gridW) continue;
        const nk = ni * gridW + nj;
        if (visited[nk] || isBlockedCell(ni, nj)) continue;
        // Для диагонали проверяем оба ортогональных угла, чтобы не застревать в стенах
        if (di !== 0 && dj !== 0 && (isBlockedCell(ci + di, cj) || isBlockedCell(ci, cj + dj))) continue;
        visited[nk] = 1;
        parent[nk] = cur;
        queue.push(nk);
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

  // Поиск безопасной точки укрытия за стеной относительно игрока
  function findBestCoverPoint(b, player, gridW, gridH, hitsSolid, hasLosBetween) {
    const baseAng = Math.atan2(b.x - player.x, b.z - player.z);
    let bestPt = null;
    let bestScore = -1e9;
    const radii = [2.6, 4.4, 6.4];
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      for (let ai = 0; ai < 10; ai++) {
        const a = baseAng + (ai / 10) * TAU;
        const cx = b.x + Math.sin(a) * r;
        const cz = b.z + Math.cos(a) * r;
        if (hitsSolid(cx, cz, 0.58)) continue;
        const blockedFromPlayer = !hasLosBetween(cx, cz, player.x, player.z);
        if (!blockedFromPlayer) continue;
        const distPlayer = Math.hypot(cx - player.x, cz - player.z);
        const distBot = Math.hypot(cx - b.x, cz - b.z);
        // Предпочитаем близкое укрытие, которое при этом не загоняет вплотную к игроку
        const score = (distPlayer > 4.5 ? 6 : distPlayer) - distBot * 0.85;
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

    // Инициализация расширенной памяти бота
    if (!b.aiInit) {
      b.aiInit = true;
      b.aiState = 'engage';
      b.aiReactT = Math.random() * diff.reactInterval;
      b.aiPathT = Math.random() * 0.3;
      b.aiPath = null;
      b.aiPathIdx = 0;
      b.aiCoverPt = null;
      b.aiCoverT = 0;
      b.aiPeekT = 0;
      b.aiFeintDir = Math.random() < 0.5 ? 1 : -1;
      b.aiFeintT = 0.6 + Math.random() * 1.1;
      b.aiAimErr = (Math.random() - 0.5) * 2 * diff.aimJitter;
      b.aiNoiseT = 0.3 + Math.random() * 0.6;
      b.aiRole = Math.random() < 0.45 ? 'flanker' : 'pressure';
    }

    b.aiReactT -= dt;
    b.aiPathT -= dt;
    b.aiFeintT -= dt;
    b.aiNoiseT -= dt;
    if (b.aiCoverT > 0) b.aiCoverT -= dt;
    if (b.aiPeekT > 0) b.aiPeekT -= dt;

    if (b.aiFeintT <= 0) {
      b.aiFeintDir *= -1;
      b.aiFeintT = 0.55 + Math.random() * 0.95;
    }
    if (b.aiNoiseT <= 0) {
      b.aiAimErr = (Math.random() - 0.5) * 2 * diff.aimJitter;
      b.aiNoiseT = 0.28 + Math.random() * 0.45;
    }

    // 1. Предсказание цели (упреждение по скорости игрока)
    const pvx = ctx.playerVx || 0;
    const pvz = ctx.playerVz || 0;
    const projSpeed = (wObj && wObj.speed) ? Math.min(22, wObj.speed * 0.7) : 14;
    const leadT = isRanged ? clamp((d / projSpeed) * diff.leadFactor, 0, 0.55) : clamp((d / 8.0) * 0.32 * diff.leadFactor, 0, 0.25);
    const predX = player.x + pvx * leadT;
    const predZ = player.z + pvz * leadT;

    // Угол выстрела с человеческой погрешностью
    const rawAimAng = Math.atan2(predX - b.x, predZ - b.z) + b.aiAimErr;
    const aimX = b.x + Math.sin(rawAimAng) * Math.max(2, d);
    const aimZ = b.z + Math.cos(rawAimAng) * Math.max(2, d);

    // 2. Реакция на прицел игрока (живой игрок не стоит на месте, когда на него смотрят!)
    let underPlayerAim = false;
    if (los && d < 14 && diff.aimEvade > 0.1) {
      const pFwdX = Math.sin(player.heading || 0);
      const pFwdZ = Math.cos(player.heading || 0);
      const toBotX = (b.x - player.x) / Math.max(0.1, d);
      const toBotZ = (b.z - player.z) / Math.max(0.1, d);
      const aimDot = pFwdX * toBotX + pFwdZ * toBotZ;
      if (aimDot > 0.935 && Math.random() < diff.aimEvade * dt * 5) {
        underPlayerAim = true;
        if (b.dodgeCd <= 0 && b.wind <= 0) {
          b.dodgeT = 0.2 + 0.08 * diff.flankSkill;
          b.dodgeCd = diff.dodgeCd;
          const cross = pFwdX * toBotZ - pFwdZ * toBotX;
          b.dodgeDir = cross >= 0 ? 1 : -1;
        }
      }
    }

    // 3. Оценка числа союзников, уже идущих в лоб, для командного окружения
    let frontAllies = 0;
    const bots = ctx.bots || [];
    for (let i = 0; i < bots.length; i++) {
      const o = bots[i];
      if (o === b || o.dead || o.boss) continue;
      const od = Math.hypot(player.x - o.x, player.z - o.z);
      if (od < d + 1.5 && od < 9.5) frontAllies++;
    }
    const shouldFlank = (b.aiRole === 'flanker' || frontAllies >= 1) && d > 2.6 && d < 15 && diff.flankSkill > 0.25;

    // 4. Принятие тактического решения (Finite State + Utility)
    const hpFrac = b.hp / Math.max(1, b.max);
    const lowHp = hpFrac < diff.retreatHp;
    const inMeleeDanger = isRanged && d < 4.5 && los;
    let moveTx = los ? player.x : (b.lastPx ?? player.x);
    let moveTz = los ? player.z : (b.lastPz ?? player.z);
    let spdMult = diff.spdMult;
    let holdFire = false;
    let stateName = 'engage';

    // Приоритет A: Отступление в укрытие при низком HP или в момент перезарядки/отката
    const wantCoverForReload = isRanged && b.atkCd > 0.28 && los && d < 12 && diff.peekSkill > 0.4;
    if ((lowHp || wantCoverForReload) && diff.coverSkill > 0.2 && d < 15) {
      if (!b.aiCoverPt || b.aiCoverT <= 0 || !ctx.hasLosBetween(b.aiCoverPt[0], b.aiCoverPt[1], player.x, player.z) === false) {
        const pt = findBestCoverPoint(b, player, ctx.gridW, ctx.gridH, ctx.hitsSolid, ctx.hasLosBetween);
        if (pt) {
          b.aiCoverPt = pt;
          b.aiCoverT = lowHp ? 1.6 : 0.75;
        }
      }
      if (b.aiCoverPt) {
        stateName = lowHp ? 'retreat_cover' : 'peek_cover';
        moveTx = b.aiCoverPt[0];
        moveTz = b.aiCoverPt[1];
        spdMult *= lowHp ? 1.14 : 1.05;
        if (lowHp && Math.hypot(moveTx - b.x, moveTz - b.z) > 1.2) holdFire = true;
      } else if (lowHp && los) {
        stateName = 'kite_back';
        const awayX = -dx / d, awayZ = -dz / d;
        const sideX = -awayZ * b.aiFeintDir, sideZ = awayX * b.aiFeintDir;
        moveTx = b.x + (awayX * 4.5 + sideX * 2.4);
        moveTz = b.z + (awayZ * 4.5 + sideZ * 2.4);
        spdMult *= 1.12;
      }
    }
    // Приоритет B: Дальний бой (кайтинг и джигл-пикинг как у живого стрелка)
    else if (isRanged && los) {
      const idealMin = Math.min(5.8, (wObj.range || 10) * 0.45);
      const idealMax = Math.min(11.5, (wObj.range || 10) * 0.85);
      const perpX = (-dz / d) * b.aiFeintDir;
      const perpZ = (dx / d) * b.aiFeintDir;
      if (inMeleeDanger || d < idealMin) {
        stateName = 'kite_away';
        moveTx = b.x - (dx / d) * 3.8 + perpX * 2.4;
        moveTz = b.z - (dz / d) * 3.8 + perpZ * 2.4;
        spdMult *= 1.08;
      } else if (d > idealMax) {
        stateName = 'close_range';
        moveTx = predX + perpX * 1.8;
        moveTz = predZ + perpZ * 1.8;
      } else {
        stateName = underPlayerAim ? 'evade_strafe' : 'strafe_duel';
        moveTx = b.x + perpX * 3.4;
        moveTz = b.z + perpZ * 3.4;
        spdMult *= 1.04;
      }
    }
    // Приоритет C: Ближний бой с фланговым обходом и дистанционированием (spacing)
    else if (los) {
      const reach = wObj ? wObj.range * 0.92 : 2.1;
      if (b.atkCd > 0.25 && d < reach + 1.2 && diff.flankSkill > 0.35) {
        // Откат оружия — не прилипаем тупо, а делаем короткий отшаг/сайдстеп
        stateName = 'melee_spacing';
        const perpX = (-dz / d) * b.aiFeintDir;
        const perpZ = (dx / d) * b.aiFeintDir;
        moveTx = b.x - (dx / d) * 1.6 + perpX * 2.5;
        moveTz = b.z - (dz / d) * 1.6 + perpZ * 2.5;
      } else if (shouldFlank) {
        stateName = 'flank_pincer';
        const sideSign = ((b.hx + b.hz) >= 0 ? 1 : -1) * (frontAllies % 2 === 0 ? 1 : -1);
        const flankAng = Math.atan2(dx, dz) + sideSign * (0.85 + 0.35 * diff.flankSkill);
        const radius = clamp(d * 0.55, 1.8, 4.2);
        const fx = player.x - Math.sin(flankAng) * radius;
        const fz = player.z - Math.cos(flankAng) * radius;
        if (!ctx.hitsSolid(fx, fz, 0.55)) {
          moveTx = fx;
          moveTz = fz;
        } else {
          const perpX = (-dz / d) * sideSign;
          const perpZ = (dx / d) * sideSign;
          moveTx = predX + perpX * 2.2;
          moveTz = predZ + perpZ * 2.2;
        }
        spdMult *= 1.08;
      } else {
        stateName = 'melee_feint';
        const perpX = (-dz / d) * b.aiFeintDir * (d > 2.2 ? 1.5 : 0.6);
        const perpZ = (dx / d) * b.aiFeintDir * (d > 2.2 ? 1.5 : 0.6);
        moveTx = predX + perpX;
        moveTz = predZ + perpZ;
        if (d < 4.5 && diff.id === 'pro') spdMult *= 1.08;
      }
    }
    // Приоритет D: Игрок скрылся за стеной — идём по кратчайшему BFS-пути к последней точке
    else {
      stateName = 'hunt_path';
      if (b.aiPathT <= 0 || !b.aiPath || !b.aiPath.length) {
        b.aiPathT = 0.32 + Math.random() * 0.18;
        b.aiPath = findGridPath(b.x, b.z, moveTx, moveTz, ctx.gridW, ctx.gridH, ctx.isBlockedCell, 420);
        b.aiPathIdx = 0;
      }
      if (b.aiPath && b.aiPath.length) {
        while (b.aiPathIdx < b.aiPath.length - 1 && Math.hypot(b.aiPath[b.aiPathIdx][0] - b.x, b.aiPath[b.aiPathIdx][1] - b.z) < 1.15) {
          b.aiPathIdx++;
        }
        const wp = b.aiPath[b.aiPathIdx];
        if (wp) {
          moveTx = wp[0];
          moveTz = wp[1];
        }
      }
      spdMult *= 1.04;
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
