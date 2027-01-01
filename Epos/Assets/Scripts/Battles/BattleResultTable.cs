using System;
using System.Collections.Generic;
using System.Text;
using TMPro;
using UnityEngine;

using Battles.Result;
using Battles.Simulation;

namespace Battles
{
    /// <summary>
    /// 결과 창의 기사별 표(확정 원리 3절: 기본 3칸 처치 · 준 피해 · 생존 → 전부 11칸). 이름 · 성향은 늘 보이고, 나머지 칸은 «전부 보기»에서 더해진다.
    /// 칸 하나 = 글 하나(기사마다 한 줄). 우리 편이 위 · 상대가 아래 · MVP 줄은 옅은 바탕 · 쓰러진 기사는 이름만 흐리게(숫자는 진 판에서도 읽히게 그대로). 크기 · 색은 ⚑ 임시값.
    /// </summary>
    internal sealed class BattleResultTable
    {
        private readonly struct Column
        {
            public readonly string Title;
            public readonly float Width;
            public readonly bool IsBasic;
            public readonly Func<BattleResultRow, string> Read;

            public Column(string title, float width, bool isBasic, Func<BattleResultRow, string> read)
            {
                Title = title;
                Width = width;
                IsBasic = isBasic;
                Read = read;
            }
        }

        // ── ⚑ 임시값(1920×1080 기준 화면) ──
        private const float RowHeight = 46f;
        private const float MaxHeight = RowHeight * 7f;   // 머리 줄 + 기사 여섯 — 더 많으면 줄을 낮춰 이 안에 넣는다
        private const float FontSize = 32f;
        private const float FontShareOfRow = 0.72f;
        private const float TextDrop = 5f;   // 글 덩이를 줄 가운데로 내리는 양
        private const float ColumnGap = 12f;
        private const float BasicColumnGap = 56f;
        private const float SidePadding = 24f;
        private const float LineThickness = 2f;
        private const float NoteFontSize = 26f;
        private const float NoteGap = 6f;

        private const string HeadHex = "#FFFFFF99";
        private const string DownAlpha = "B3";
        private static readonly Color LineColor = new Color(1f, 1f, 1f, 0.25f);
        private static readonly Color MvpRowColor = new Color(1f, 1f, 1f, 0.1f);
        private static readonly Color NoteColor = new Color(1f, 1f, 1f, 0.6f);
        private static readonly Vector2 TopCenter = new Vector2(0.5f, 1f);

        // 차례 · 뜻은 통의 결과 표 그대로(«그로기 유발»만 체간이 없어 «막음/피함» ⚑ · «차단»은 까닭 줄과 같은 말 «끊음»).
        private static readonly Column[] Columns =
        {
            new Column("기사", 430f, true, null),
            new Column("성향", 80f, true, row => row.DispositionTag),
            new Column("처치", 80f, true, row => row.Kills.ToString()),
            new Column("쓰러짐", 104f, false, row => row.Deaths.ToString()),
            new Column("도움", 80f, false, row => row.Assists.ToString()),
            new Column("준 피해", 112f, true, row => row.Dealt.ToString()),
            new Column("받은 피해", 140f, false, row => row.Taken.ToString()),
            new Column("막음/피함", 140f, false, row => $"{row.Guards}/{row.Evades}"),
            new Column("궁극기", 110f, false, row => row.HasUltimate ? $"{row.UltCasts}/{row.UltHits}/{row.UltBroken}" : "—"),
            new Column("끊음", 80f, false, row => row.UltBreaks.ToString()),
            new Column("생존", 120f, true, row => $"{row.AliveSec:0.0}초"),
        };

        private static readonly string Note =
            $"도움 = 내가 때린 적이 {BattleResultTally.AssistSec:0}초 안에 쓰러짐 • 궁극기 = 쏨/맞힌 적/끊김 • 끊음 = 상대 궁극기를 끊음";

        private readonly RectTransform _root = null;
        private readonly TextMeshProUGUI[] _texts = new TextMeshProUGUI[Columns.Length];
        private readonly RectTransform _mvpRow = null;
        private readonly RectTransform _headLine = null;
        private readonly RectTransform _teamLine = null;
        private readonly TextMeshProUGUI _note = null;
        private readonly StringBuilder _builder = new StringBuilder(256);
        private int _rowCount = 0;
        private int _allyCount = 0;
        private int _mvpIndex = -1;

        /// <summary>전부 11칸을 보이나(아니면 기본 3칸).</summary>
        public bool ShowsAllColumns { get; private set; }

        /// <param name="top">표의 윗변(부모 가운데 기준).</param>
        public BattleResultTable(Transform parent, TMP_FontAsset font, float top)
        {
            _root = (RectTransform)new GameObject("Table", typeof(RectTransform)).transform;
            _root.SetParent(parent, false);
            _root.pivot = TopCenter;
            _root.sizeDelta = new Vector2(0f, MaxHeight);
            _root.anchoredPosition = new Vector2(0f, top);

            _mvpRow = BattleHudParts.CreateImage("MvpRow", _root, MvpRowColor, TopCenter, Vector2.zero, Vector2.zero).rectTransform;
            _headLine = BattleHudParts.CreateImage("HeadLine", _root, LineColor, TopCenter, Vector2.zero, Vector2.zero).rectTransform;
            _teamLine = BattleHudParts.CreateImage("TeamLine", _root, LineColor, TopCenter, Vector2.zero, Vector2.zero).rectTransform;
            for (int i = 0; i < Columns.Length; i++)
            {
                _texts[i] = BattleHudParts.CreateText(Columns[i].Title, _root, font, FontSize, TopCenter, Vector2.zero, new Vector2(Columns[i].Width, MaxHeight));
                _texts[i].alignment = i == 0 ? TextAlignmentOptions.TopLeft : TextAlignmentOptions.TopRight;
            }

            _note = BattleHudParts.CreateText("Note", _root, font, NoteFontSize, TopCenter, new Vector2(0f, -MaxHeight - NoteGap), new Vector2(0f, NoteFontSize * 1.4f));
            _note.color = NoteColor;
            _note.text = Note;

            SetActive(false);
        }

        public void SetActive(bool active)
        {
            if (_root != null && _root.gameObject.activeSelf != active)
                _root.gameObject.SetActive(active);
        }

        /// <param name="rows">우리 편 먼저 · 상대가 뒤.</param>
        public void Fill(IReadOnlyList<BattleResultRow> rows)
        {
            if (_root == null)
                return;

            _rowCount = rows.Count;
            _allyCount = 0;
            _mvpIndex = -1;
            for (int i = 0; i < rows.Count; i++)
            {
                if (rows[i].Team == BattleTeam.Ally)
                    _allyCount++;
                if (rows[i].Badge.Length > 0)
                    _mvpIndex = i;
            }

            float rowHeight = GetRowHeight();
            for (int column = 0; column < Columns.Length; column++)
            {
                _builder.Clear();
                _builder.Append("<line-height=").Append(Mathf.RoundToInt(rowHeight)).Append("><color=").Append(HeadHex).Append('>').Append(Columns[column].Title).Append("</color>");
                foreach (var row in rows)
                {
                    _builder.Append('\n');
                    if (column == 0)
                        AppendName(row);
                    else
                        _builder.Append(Columns[column].Read(row));
                }

                _texts[column].fontSize = Mathf.Min(FontSize, rowHeight * FontShareOfRow);
                _texts[column].text = _builder.ToString();
            }

            Place();
        }

        public void SetAllColumns(bool showsAll)
        {
            ShowsAllColumns = showsAll;
            Place();
        }

        // 보이는 칸만 모아 가운데로.
        private void Place()
        {
            if (_root == null)
                return;

            float gap = ShowsAllColumns ? ColumnGap : BasicColumnGap;
            float width = -gap;
            foreach (var column in Columns)
            {
                if (ShowsAllColumns || column.IsBasic)
                    width += column.Width + gap;
            }

            float x = width * -0.5f;
            for (int i = 0; i < Columns.Length; i++)
            {
                bool isShown = ShowsAllColumns || Columns[i].IsBasic;
                _texts[i].gameObject.SetActive(isShown);
                if (!isShown)
                    continue;

                _texts[i].rectTransform.anchoredPosition = new Vector2(x + Columns[i].Width * 0.5f, -TextDrop);
                x += Columns[i].Width + gap;
            }

            float rowHeight = GetRowHeight();
            float fullWidth = width + SidePadding * 2f;
            PlaceStripe(_headLine, _rowCount > 0, -rowHeight, fullWidth, LineThickness);
            PlaceStripe(_teamLine, _allyCount > 0 && _allyCount < _rowCount, -rowHeight * (1 + _allyCount), fullWidth, LineThickness);
            PlaceStripe(_mvpRow, _mvpIndex >= 0, -rowHeight * (1 + _mvpIndex), fullWidth, rowHeight);
            _note.gameObject.SetActive(ShowsAllColumns);
        }

        private float GetRowHeight() => Mathf.Min(RowHeight, MaxHeight / (_rowCount + 1));

        private void AppendName(BattleResultRow row)
        {
            _builder.Append("<color=").Append(row.Team == BattleTeam.Ally ? BattleResultView.AllyHex : BattleResultView.EnemyHex)
                .Append(row.Deaths > 0 ? DownAlpha : "FF").Append('>').Append(row.Name).Append("</color>");
            if (row.Badge.Length > 0)
                _builder.Append("  <size=70%><color=").Append(BattleResultView.MvpBadgeHex).Append('>').Append(row.Badge).Append("</color></size>");
        }

        private static void PlaceStripe(RectTransform stripe, bool active, float y, float width, float height)
        {
            stripe.gameObject.SetActive(active);
            stripe.sizeDelta = new Vector2(width, height);
            stripe.anchoredPosition = new Vector2(0f, y);
        }
    }
}
