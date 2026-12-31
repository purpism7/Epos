// 기사마다 얼굴 본보기 하나를 고른다(순수 — 자리 · 편을 모른다). ⚑ 본보기 여섯뿐: 인물 데이터와 이으면 이 파일이 필요 없어진다.
//  - 같은 기사는 어디에 서도 · 어느 편이어도 같은 얼굴이다.
//  - 한 판의 서로 다른 기사는 여섯까지 얼굴이 겹치지 않는다. 본보기가 모자라 임자 없는 얼굴은 여러 기사가 나눠 쓴다 —
//    함께 나온 기사끼리 부딪치면 id 차례로 뒤의 기사가 빈 얼굴로 비킨다(그래서 이런 기사만 함께 나온 기사에 따라 얼굴이 바뀔 수 있다).
using System;
using System.Collections.Generic;

namespace Epos.Portrait
{
    public static class PortraitLooks
    {
        public const int Count = 6;

        // ⚑ 임자가 있는 얼굴(차례 = 본보기 번호). 나머지 번호는 다른 기사들이 나눠 쓴다.
        private static readonly string[] Owners = { "라디아애버하트", "포치", "엘라이" };

        /// <summary>한 판에 나온 기사들(id · 같은 id 가 여러 번이어도 된다)의 본보기 번호(0 ~ Count-1), 받은 차례대로.</summary>
        public static int[] Assign(IReadOnlyList<string> knightIds)
        {
            var sortedIds = new SortedSet<string>(knightIds, StringComparer.Ordinal);
            var lookById = new Dictionary<string, int>(StringComparer.Ordinal);
            var isTaken = new bool[Count];
            foreach (string id in sortedIds)
            {
                int owned = Array.IndexOf(Owners, id);
                if (owned >= 0) { lookById[id] = owned; isTaken[owned] = true; }
            }

            foreach (string id in sortedIds)
            {
                if (lookById.ContainsKey(id)) continue;
                int look = PickShared(id, isTaken); lookById[id] = look; isTaken[look] = true;
            }

            var looks = new int[knightIds.Count];
            for (int i = 0; i < looks.Length; i++) looks[i] = lookById[knightIds[i]];
            return looks;
        }

        // 제 얼굴 → 나눠 쓰는 다른 얼굴 → 이 판에 임자가 없는 얼굴 → (일곱째 기사부터) 겹치더라도 제 얼굴.
        private static int PickShared(string id, bool[] isTaken)
        {
            int sharedCount = Count - Owners.Length, sum = 0;
            foreach (char letter in id) sum += letter;
            int own = sum % sharedCount;
            for (int step = 0; step < sharedCount; step++)
            {
                int look = Owners.Length + (own + step) % sharedCount;
                if (!isTaken[look]) return look;
            }

            int free = Array.IndexOf(isTaken, false);
            return free >= 0 ? free : Owners.Length + own;
        }
    }
}
