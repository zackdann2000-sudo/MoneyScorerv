// GreenScorer 8.0.0 — modulo poisson.js reconstruido do Hermes bytecode
// fonte: apktool_out/assets/index.android.bundle, funcoes #27048-#27052
// hermes-dec 0.1.8 (hbc-decompiler). Registro de nivel de registrador, nao fonte original.

   r1 = a5;
        r2 = function(a0) { // Original name: logFactorial, environment: r0
            _fun27049: for(var _fun27049_ip = 0; ; ) switch(_fun27049_ip) {
case 0:
                r4 = a0;
                r3 = 2;
                r5 = r3 <= r4;
                r1 = 0;
                r2 = global;
                r0 = 0;
                if(!r5) { _fun27049_ip = 49; continue _fun27049 }
case 19:
                r6 = r2.Math;
                r5 = r6.log;
                r5 = r5.bind(r6)(r3);
                r1 = r1 + r5;
                r3 = r3 + 1;
                r0 = r1;
                if(r3 <= r4) { _fun27049_ip = 19; continue _fun27049 }
case 49:
                return r0;
            }
        };
        var _closure1_slot0 = r2;
        r2 = function(a0, a1) { // Original name: poissonPmf, environment: r0
            _fun27050: for(var _fun27050_ip = 0; ; ) switch(_fun27050_ip) {
case 0:
                r6 = a0;
                r1 = a1;
                r0 = 0;
                if(!(!(r6 <= r0))) { _fun27050_ip = 78; continue _fun27050 }
case 12:
                r4 = -r6;
                r2 = global;
                r5 = r2.Math;
                r3 = r5.log;
                r3 = r3.bind(r5)(r6);
                r3 = r1 * r3;
                r4 = r4 + r3;
                r5 = _closure1_slot0;
                r3 = undefined;
                r3 = r5.bind(r3)(r1);
                r4 = r4 - r3;
                r3 = r2.Math;
                r2 = r3.exp;
                r2 = r2.bind(r3)(r4);
                return r2;
case 78:
                r0 = 0;
                if(!(r1 === r0)) { _fun27050_ip = 87; continue _fun27050 }
case 84:
                r0 = 1;
case 87:
                return r0;
            }
        };
        var _closure1_slot1 = r2;
        r2 = function(a0, a1) { // Original name: poissonCdf, environment: r0
            _fun27051: for(var _fun27051_ip = 0; ; ) switch(_fun27051_ip) {
case 0:
                r8 = a0;
                r7 = a1;
                r1 = global;
                r2 = r1.Number;
                r0 = r2.isFinite;
                r0 = r0.bind(r2)(r8);
                if(!r0) { _fun27051_ip = 104; continue _fun27051 }
case 28:
                r0 = 0;
                if(!(!(r8 <= r0))) { _fun27051_ip = 104; continue _fun27051 }
case 34:
                if(!(!(r7 < r0))) { _fun27051_ip = 102; continue _fun27051 }
case 38:
                r9 = r0 <= r7;
                r5 = undefined;
                r3 = 0;
                r2 = 0;
                r4 = 0;
                if(!r9) { _fun27051_ip = 80; continue _fun27051 }
case 56:
                r9 = _closure1_slot1;
                r9 = r9.bind(r5)(r8, r2);
                r3 = r3 + r9;
                r2 = r2 + 1;
                r4 = r3;
                if(r2 <= r7) { _fun27051_ip = 56; continue _fun27051 }
case 80:
                r3 = r1.Math;
                r2 = r3.min;
                r1 = 1;
                r1 = r2.bind(r3)(r1, r4);
                return r1;
case 102:
                return r0;
case 104:
                r0 = 1;
                return r0;
            }
        };
        var _closure1_slot2 = r2;
        r3 = global;
        r6 = r3.Object;
        r5 = r6.defineProperty;
        r4 = {};
        r3 = true;
        r4['value'] = r3;
        r3 = '__esModule';
        r3 = r5.bind(r6)(r1, r3, r4);
        r1['poissonCdf'] = r2;
        r0 = function(a0, a1) { // Original name: poissonOverProbability, environment: r0
            _fun27052: for(var _fun27052_ip = 0; ; ) switch(_fun27052_ip) {
case 0:
                r4 = a0;
                r3 = a1;
                r0 = global;
                r2 = r0.Number;
                r1 = r2.isFinite;
                r1 = r1.bind(r2)(r4);
                if(!r1) { _fun27052_ip = 129; continue _fun27052 }
case 28:
                r6 = 0;
                if(!(!(r4 < r6))) { _fun27052_ip = 129; continue _fun27052 }
case 34:
                r2 = r0.Number;
                r1 = r2.isFinite;
                r1 = r1.bind(r2)(r3);
                if(!r1) { _fun27052_ip = 129; continue _fun27052 }
case 54:
                r2 = r0.Math;
                r1 = r2.floor;
                r3 = r1.bind(r2)(r3);
                r2 = _closure1_slot2;
                r1 = undefined;
                r1 = r2.bind(r1)(r4, r3);
                r3 = 1;
                r5 = r3 - r1;
                r2 = r0.Math;
                r1 = r2.min;
                r4 = r0.Math;
                r0 = r4.max;
                r0 = r0.bind(r4)(r6, r5);
                r0 = r1.bind(r2)(r3, r0);
                return r0;
case 129:
                r0 = 0;
                return r0;
            }
        };
        r1['poissonOverProbability'] = r0;
        r0 = undefined;
 