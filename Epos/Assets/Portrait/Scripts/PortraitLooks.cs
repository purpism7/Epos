// 한 판에 나온 기사마다 쓸 얼굴의 이름을 정한다(순수 — 자리 · 편을 모른다).
//  - 생김새 표(PortraitLookTable)에 있는 기사 = 제 얼굴(이름 = 기사 id). 누구와 나와도 · 어느 편이어도 같다.
//  - 표에 없는 기사 = ⚑ 나눠 쓰는 얼굴 여섯 가운데 하나. 함께 나온 기사끼리 부딪치면 id 차례로 뒤의 기사가 빈 얼굴로 비킨다
//    (그래서 이런 기사만 함께 나온 기사에 따라 얼굴이 바뀔 수 있다 · 일곱째부터는 겹친다).
using System;
using System.Collections.Generic;

namespace Epos.Portrait
{
    public static class PortraitLooks
    {
        private const string SharedPrefix = "나눠 쓰는 얼굴 ";

        public static readonly string[] SharedNames = { SharedPrefix + "1", SharedPrefix + "2", SharedPrefix + "3", SharedPrefix + "4", SharedPrefix + "5", SharedPrefix + "6" };

        /// <summary>한 판에 나온 기사들(id · 같은 id 가 여러 번이어도 된다)의 얼굴 이름, 받은 차례대로.</summary>
        public static string[] Assign(IReadOnlyList<string> knightIds, PortraitLookTable table)
        {
            var lookById = new Dictionary<string, string>(StringComparer.Ordinal);
            var isTaken = new bool[SharedNames.Length];
            foreach (string id in new SortedSet<string>(knightIds, StringComparer.Ordinal))
            {
                if (table.Has(id)) { lookById[id] = id; continue; }
                int shared = PickShared(id, isTaken); lookById[id] = SharedNames[shared]; isTaken[shared] = true;
            }

            var looks = new string[knightIds.Count];
            for (int i = 0; i < looks.Length; i++) looks[i] = lookById[knightIds[i]];
            return looks;
        }

        /// <summary>얼굴 이름의 생김새(부를 때마다 새것).</summary>
        public static PortraitSpec MakeSpec(string look, PortraitLookTable table)
        {
            int shared = Array.IndexOf(SharedNames, look);
            PortraitSpec spec;
            switch (shared)
            {
                case -1: return table.MakeSpec(look);
                case 4: spec = PortraitPresets.Make("가"); spec.Front = "둥근"; spec.Back = "물결단발"; spec.HairColor = new[] { 150, 64, 60 }; spec.Iris = "붉은"; return spec;
                case 5: spec = PortraitPresets.Make("나"); spec.Front = "눈가림"; spec.Back = "풀린긴머리"; spec.HairColor = new[] { 92, 112, 150 }; spec.Iris = "회색"; return spec;
                default: return PortraitPresets.Make(PortraitPresets.Names[shared]);
            }
        }

        private static int PickShared(string id, bool[] isTaken)
        {
            int sum = 0;
            foreach (char letter in id) sum += letter;
            int own = sum % isTaken.Length;
            for (int step = 0; step < isTaken.Length; step++)
            {
                int look = (own + step) % isTaken.Length;
                if (!isTaken[look]) return look;
            }
            return own;
        }
    }
}
