using System.Collections.Generic;
using UnityEngine;

namespace Battles.Setup
{
    /// <summary>
    /// 포메이션 4열 × 5칸(설정 3층 한 장 2절 🔵). 칸 번호 = 열 × 5 + 줄.
    /// 열 0 최후열 · 1 후열 · 2 전열 · 3 최전열 — 아군은 왼쪽(오른쪽이 적 쪽 · 원리 3절 «좌 = 아군»). 처음 열린 열 = 후열 · 전열(🔵 2-2).
    /// 자리 값은 ⚑: 지금 3대3 장면의 아군 자리(x −6 · y 4.5 / 0 / −4.5)가 전열 0 · 2 · 4칸에 오게 맞췄다.
    /// </summary>
    public static class FormationGrid
    {
        public const int Columns = 4;
        public const int RowsPerColumn = 5;
        public const int CellCount = Columns * RowsPerColumn;
        public const int NoCell = -1;

        public const int RearmostColumn = 0;
        public const int BackColumn = 1;
        public const int FrontColumn = 2;
        public const int FrontmostColumn = 3;

        private static readonly string[] ColumnNames = { "최후열", "후열", "전열", "최전열" };

        // ── ⚑ 임시값(유니티 단위) ──
        private static readonly float[] ColumnX = { -11f, -8.5f, -6f, -3.5f };
        private const float RowSpacing = 2.25f;

        // 새로 고른 기사가 들어갈 차례 ⚑: 가운데 줄부터 바깥으로 — 근접은 전열부터, 원거리는 후열부터
        // (원거리가 든 2,354 편성에서 모두 전열이면 53% · 원거리를 후열에 두면 77% 이겼다).
        private static readonly int[] RowFillOrder = { 2, 0, 4, 1, 3 };

        public static int Cell(int column, int row) => column * RowsPerColumn + row;

        public static int ColumnOf(int cell) => cell / RowsPerColumn;

        public static int RowOf(int cell) => cell % RowsPerColumn;

        public static bool IsValid(int cell) => cell >= 0 && cell < CellCount;

        /// <summary>지금 기사를 세울 수 있는 칸(후열 · 전열).</summary>
        public static bool IsOpen(int cell)
        {
            if (!IsValid(cell))
                return false;

            int column = ColumnOf(cell);
            return column == BackColumn || column == FrontColumn;
        }

        public static string ColumnName(int column) => column >= 0 && column < Columns ? ColumnNames[column] : string.Empty;

        /// <summary>아군 칸의 장면 자리(줄 0 = 위).</summary>
        public static Vector2 AllyPosition(int cell)
        {
            if (!IsValid(cell))
                return Vector2.zero;

            return new Vector2(ColumnX[ColumnOf(cell)], (RowsPerColumn / 2 - RowOf(cell)) * RowSpacing);
        }

        /// <summary>장면 자리에 가장 가까운 열린 칸(장면에 처음 서 있던 기사를 칸으로 옮겨 적을 때). 같으면 번호가 작은 칸.</summary>
        public static int NearestOpenCell(Vector2 position, ICollection<int> taken = null)
        {
            int best = NoCell;
            float bestSqr = float.MaxValue;
            for (int cell = 0; cell < CellCount; cell++)
            {
                if (!IsOpen(cell) || (taken != null && taken.Contains(cell)))
                    continue;

                float sqr = (AllyPosition(cell) - position).sqrMagnitude;
                if (sqr < bestSqr)
                {
                    bestSqr = sqr;
                    best = cell;
                }
            }

            return best;
        }

        /// <summary>비어 있는 첫 열린 칸(근접 = 전열 가운데부터 · 원거리 = 후열 가운데부터). 없으면 NoCell.</summary>
        public static int FirstFreeOpenCell(ICollection<int> taken, bool isRanged = false)
        {
            int cell = FirstFreeCellIn(isRanged ? BackColumn : FrontColumn, taken);
            return cell != NoCell ? cell : FirstFreeCellIn(isRanged ? FrontColumn : BackColumn, taken);
        }

        private static int FirstFreeCellIn(int column, ICollection<int> taken)
        {
            foreach (int row in RowFillOrder)
            {
                int cell = Cell(column, row);
                if (taken == null || !taken.Contains(cell))
                    return cell;
            }

            return NoCell;
        }
    }
}
