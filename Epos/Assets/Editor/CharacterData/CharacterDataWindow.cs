using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

using UnityEditor;
using UnityEngine;

namespace Characters.Data.EditorTools
{
    /// <summary>
    /// 캐릭터 데이터 입력 창(Tools/Epos/캐릭터 데이터). 기사 · 종류(병종 · 몬스터) 두 파일을 고치고 JSON 으로 저장한다.
    /// - 칸 = 전달 한 장(능력치 칸) 2절의 42칸 + 패시브 + 유니티 전용 5칸. 칸마다 왼쪽 체크를 끄면 비운다(JSON 에 키를 적지 않음).
    ///   빈 칸에는 게임이 대신 쓰는 값(«비움 →»)을 흐리게 보인다 — 기사의 1층은 종류 값, 그 밖은 칸 정의의 «없을 때».
    /// - 저장하지 않은 편집은 스크립트 다시 읽기 · 플레이 시작에도 남고, 창을 닫을 때 저장할지 묻는다.
    /// </summary>
    public sealed class CharacterDataWindow : EditorWindow
    {
        private enum Tab
        {
            Knights = 0,
            Kinds = 1,
        }

        private const float ListWidth = 260f;
        private const float LabelWidth = 112f;
        private const float KeyWidth = 104f;
        private const float BadgeWidth = 44f;
        private const string NewKnightName = "새 기사";
        private const string NewKindName = "새 종류";

        private static readonly string[] PassiveMenuForKind = { "비움 (= 없음)", "없음", "패링", "대시" };
        private static readonly PassiveSkill?[] PassiveMenuValues = { null, PassiveSkill.None, PassiveSkill.Parry, PassiveSkill.Dash };
        private static readonly string[] DispositionMenu =
        {
            "비움 (= 없음 · 옛 규칙)", "결투 선호", "보호 우선", "후방 유지", "전방 돌파", "위험 회피",
            "광역 스킬 선호", "스킬 아끼기", "후퇴 거부", "추격 집착", "라인 고수",
        };
        private static readonly KnightDisposition?[] DispositionMenuValues =
        {
            null, KnightDisposition.Duel, KnightDisposition.Protect, KnightDisposition.Rearguard, KnightDisposition.Breakthrough,
            KnightDisposition.Evasive, KnightDisposition.Aoe, KnightDisposition.SaveSkill, KnightDisposition.NoRetreat,
            KnightDisposition.Pursuit, KnightDisposition.HoldLine,
        };

        [SerializeField] private Tab _tab = Tab.Knights;
        [SerializeField] private string _search = string.Empty;
        [SerializeField] private int _selectedKnight = -1;
        [SerializeField] private int _selectedKind = -1;
        [SerializeField] private List<CharacterStatGroup> _collapsedGroups = new List<CharacterStatGroup>();

        // 저장하지 않은 편집(스크립트 다시 읽기 · 플레이 시작에서 살린다).
        [SerializeField] private bool _isDirty = false;
        [SerializeField] private string _unsavedKindsJson = string.Empty;
        [SerializeField] private string _unsavedKnightsJson = string.Empty;

        private CharacterKindDataFile _kinds = new CharacterKindDataFile();
        private KnightDataFile _knights = new KnightDataFile();
        private string _loadError = null;
        private CharacterDataIssues _issues = null;
        private Vector2 _listScroll = Vector2.zero;
        private Vector2 _detailScroll = Vector2.zero;
        private Styles _styles = null;

        // Enter 로 확정하는 글 칸(id · 콘텐츠 키)의 고치는 중인 글. 어느 줄 · 칸의 것인지 함께 적어 다른 줄로 옮겨 붙지 않게 한다.
        private object _editOwner = null;
        private string _editSlot = null;
        private string _editText = null;

        [MenuItem("Tools/Epos/캐릭터 데이터")]
        public static void Open()
        {
            GetWindow<CharacterDataWindow>().Show();
        }

        private void OnEnable()
        {
            titleContent = new GUIContent("캐릭터 데이터");
            minSize = new Vector2(720f, 360f);
            saveChangesMessage = "캐릭터 데이터에 저장하지 않은 변경이 있습니다. 저장할까요?";

            if (_isDirty && TryRestoreUnsaved())
                hasUnsavedChanges = true;
            else
                Load();
        }

        private void OnDisable()
        {
            // 스크립트 다시 읽기 · 플레이 시작 전에 저장하지 않은 편집을 글로 남긴다(창의 칸은 유니티가 직렬화해 둔다).
            if (_isDirty)
            {
                _unsavedKindsJson = CharacterDataJson.Serialize(_kinds);
                _unsavedKnightsJson = CharacterDataJson.Serialize(_knights);
            }
        }

        public override void SaveChanges()
        {
            if (Save())
                base.SaveChanges();
        }

        public override void DiscardChanges()
        {
            ClearDirty();
            base.DiscardChanges();
        }

        // ───────────── 파일 ─────────────

        private void Load()
        {
            _loadError = null;

            try
            {
                _kinds = CharacterDataJson.Deserialize<CharacterKindDataFile>(ReadOrNull(CharacterDataPaths.KindsAssetPath));
                _knights = CharacterDataJson.Deserialize<KnightDataFile>(ReadOrNull(CharacterDataPaths.KnightsAssetPath));
            }
            catch (Exception exception)
            {
                _loadError = $"JSON 을 읽지 못했습니다 — 파일을 고친 뒤 «다시 읽기». 그동안 저장은 막습니다.\n{exception.Message}";
                _kinds = new CharacterKindDataFile();
                _knights = new KnightDataFile();
            }

            Normalize();
            ClearDirty();
        }

        private bool TryRestoreUnsaved()
        {
            try
            {
                _kinds = CharacterDataJson.Deserialize<CharacterKindDataFile>(_unsavedKindsJson);
                _knights = CharacterDataJson.Deserialize<KnightDataFile>(_unsavedKnightsJson);
                _loadError = null;
                Normalize();
                return true;
            }
            catch (Exception exception)
            {
                Debug.LogWarning($"[CharacterData] 저장하지 않은 편집을 살리지 못해 파일을 다시 읽습니다: {exception.Message}");
                return false;
            }
        }

        // 목록 안의 빈 줄(null)을 걷고, 비어 있으면 새 목록을 둔다.
        private void Normalize()
        {
            _kinds.Kinds ??= new List<CharacterKindData>();
            _knights.Knights ??= new List<KnightData>();
            _kinds.Kinds.RemoveAll(entry => entry == null);
            _knights.Knights.RemoveAll(entry => entry == null);
            _issues = null;
        }

        private bool Save()
        {
            if (_loadError != null)
            {
                EditorUtility.DisplayDialog("캐릭터 데이터", "파일을 읽지 못한 채라 저장하지 않습니다(덮어쓰면 고장 난 파일의 내용을 잃습니다). 파일을 고친 뒤 «다시 읽기».", "확인");
                return false;
            }

            var issues = GetIssues();
            if (issues.ErrorCount > 0 &&
                !EditorUtility.DisplayDialog("캐릭터 데이터", $"오류가 {issues.ErrorCount}건 있습니다(목록의 빨간 표시). 그래도 저장할까요?", "저장", "취소"))
                return false;

            try
            {
                Directory.CreateDirectory(CharacterDataPaths.AssetFolder);
                var utf8 = new UTF8Encoding(false);
                _kinds.Version = CharacterDataJson.CurrentVersion;
                _knights.Version = CharacterDataJson.CurrentVersion;
                File.WriteAllText(CharacterDataPaths.KindsAssetPath, CharacterDataJson.Serialize(_kinds) + "\n", utf8);
                File.WriteAllText(CharacterDataPaths.KnightsAssetPath, CharacterDataJson.Serialize(_knights) + "\n", utf8);
            }
            catch (Exception exception)
            {
                EditorUtility.DisplayDialog("캐릭터 데이터", $"저장하지 못했습니다.\n{exception.Message}", "확인");
                return false;
            }

            AssetDatabase.ImportAsset(CharacterDataPaths.KindsAssetPath);
            AssetDatabase.ImportAsset(CharacterDataPaths.KnightsAssetPath);
            ClearDirty();
            ShowNotification(new GUIContent("저장했습니다"));
            return true;
        }

        private void MarkDirty()
        {
            _isDirty = true;
            hasUnsavedChanges = true;
            _issues = null;
        }

        private void ClearDirty()
        {
            _isDirty = false;
            hasUnsavedChanges = false;
            _unsavedKindsJson = string.Empty;
            _unsavedKnightsJson = string.Empty;
            _issues = null;
        }

        private CharacterDataIssues GetIssues() => _issues ??= CharacterDataIssues.Build(_kinds, _knights);

        private static string ReadOrNull(string assetPath) => File.Exists(assetPath) ? File.ReadAllText(assetPath) : null;

        // ───────────── 화면 ─────────────

        private void OnGUI()
        {
            _styles ??= new Styles();

            DrawToolbar();

            if (_loadError != null)
                EditorGUILayout.HelpBox(_loadError, MessageType.Error);

            using (new EditorGUILayout.HorizontalScope())
            {
                if (_tab == Tab.Knights)
                {
                    DrawList(_knights.Knights, ref _selectedKnight, DescribeKnight);
                    DrawDetail(_knights.Knights, _selectedKnight);
                }
                else
                {
                    DrawList(_kinds.Kinds, ref _selectedKind, DescribeKind);
                    DrawDetail(_kinds.Kinds, _selectedKind);
                }
            }
        }

        private void DrawToolbar()
        {
            using (new EditorGUILayout.HorizontalScope(EditorStyles.toolbar))
            {
                var tabs = new[] { $"기사 ({_knights.Knights.Count})", $"종류 ({_kinds.Kinds.Count})" };
                var newTab = (Tab)GUILayout.Toolbar((int)_tab, tabs, EditorStyles.toolbarButton, GUILayout.Width(ListWidth));
                if (newTab != _tab)
                {
                    _tab = newTab;
                    GUI.FocusControl(null);
                }

                GUILayout.FlexibleSpace();

                var issues = GetIssues();
                if (issues.ErrorCount > 0 || issues.WarningCount > 0)
                    GUILayout.Label($"오류 {issues.ErrorCount} · 경고 {issues.WarningCount}", issues.ErrorCount > 0 ? _styles.ErrorLabel : _styles.WarningLabel);

                if (_isDirty)
                    GUILayout.Label("* 저장 안 됨", _styles.WarningLabel);

                // 대화상자 · 목록이 바뀐 뒤에는 이번 그리기를 멈춘다(ExitGUI — 레이아웃이 어긋나지 않게).
                if (_tab == Tab.Knights && GUILayout.Button(new GUIContent("배정표에서 가져오기", "기획의 인물 배정표에서 기사 id · 이름 · 클래스를 가져온다(있는 값은 덮어쓰지 않음)"), EditorStyles.toolbarButton))
                {
                    GUI.FocusControl(null);
                    ImportPeopleTable();
                    GUIUtility.ExitGUI();
                }

                if (GUILayout.Button(new GUIContent("다시 읽기", "저장된 파일을 다시 읽는다(저장하지 않은 편집은 버림)"), EditorStyles.toolbarButton))
                {
                    if (!_isDirty || EditorUtility.DisplayDialog("캐릭터 데이터", "저장하지 않은 편집을 버리고 파일을 다시 읽을까요?", "다시 읽기", "취소"))
                    {
                        GUI.FocusControl(null);
                        Load();
                    }

                    GUIUtility.ExitGUI();
                }

                using (new EditorGUI.DisabledScope(!_isDirty))
                {
                    if (GUILayout.Button(new GUIContent("저장", CharacterDataPaths.AssetFolder), EditorStyles.toolbarButton, GUILayout.Width(48f)))
                    {
                        GUI.FocusControl(null);
                        Save();
                        GUIUtility.ExitGUI();
                    }
                }
            }
        }

        // ───────────── 왼쪽 목록 ─────────────

        private void DrawList<T>(List<T> entries, ref int selected, Func<T, string> describe) where T : CharacterStatBlock, new()
        {
            using (new EditorGUILayout.VerticalScope(GUILayout.Width(ListWidth)))
            {
                _search = EditorGUILayout.TextField(_search, EditorStyles.toolbarSearchField);

                _listScroll = EditorGUILayout.BeginScrollView(_listScroll);
                var issues = GetIssues();
                for (int i = 0; i < entries.Count; i++)
                {
                    var entry = entries[i];
                    if (!Matches(entry, describe(entry)))
                        continue;

                    var rect = GUILayoutUtility.GetRect(GUIContent.none, _styles.ListRow, GUILayout.ExpandWidth(true));
                    if (i == selected)
                        EditorGUI.DrawRect(rect, _styles.SelectionColor);

                    var entryIssues = issues.For(entry);
                    string mark = entryIssues.Count > 0 ? "! " : string.Empty;
                    string title = string.IsNullOrEmpty(entry.Name) ? $"({entry.Id})" : entry.Name;
                    var markStyle = entryIssues.Any(issue => issue.IsError) ? _styles.ErrorLabel : _styles.WarningLabel;

                    var markRect = new Rect(rect.x + 4f, rect.y, string.IsNullOrEmpty(mark) ? 0f : 14f, rect.height);
                    var titleRect = new Rect(markRect.xMax, rect.y, rect.width * 0.62f - markRect.width, rect.height);
                    var subRect = new Rect(titleRect.xMax, rect.y, rect.xMax - titleRect.xMax - 4f, rect.height);
                    GUI.Label(markRect, mark, markStyle);
                    GUI.Label(titleRect, new GUIContent(title, string.Join("\n", entryIssues.Select(issue => issue.Message))), _styles.ListRow);
                    GUI.Label(subRect, describe(entry), _styles.ListRowSub);

                    if (Event.current.type == EventType.MouseDown && rect.Contains(Event.current.mousePosition))
                    {
                        selected = i;
                        GUI.FocusControl(null);
                        Event.current.Use();
                    }
                }

                EditorGUILayout.EndScrollView();

                using (new EditorGUILayout.HorizontalScope())
                {
                    // 목록이 바뀌면 이번 그리기를 멈춘다(ExitGUI — 오른쪽 칸이 지난 줄 기준의 레이아웃으로 그려지지 않게).
                    if (GUILayout.Button("+ 추가"))
                    {
                        selected = AddEntry(entries, selected);
                        GUIUtility.ExitGUI();
                    }

                    using (new EditorGUI.DisabledScope(!IsValidIndex(entries, selected)))
                    {
                        if (GUILayout.Button("복제"))
                        {
                            selected = DuplicateEntry(entries, selected);
                            GUIUtility.ExitGUI();
                        }

                        if (GUILayout.Button("삭제"))
                        {
                            selected = DeleteEntry(entries, selected);
                            GUIUtility.ExitGUI();
                        }
                    }
                }

                GUILayout.Label("캐릭터와 잇기: 캐릭터 인스펙터의 Data Id", _styles.Hint);
            }
        }

        private bool Matches(CharacterStatBlock entry, string description)
        {
            if (string.IsNullOrWhiteSpace(_search))
                return true;

            string search = _search.Trim();
            return (entry.Id ?? string.Empty).IndexOf(search, StringComparison.OrdinalIgnoreCase) >= 0 ||
                   (entry.Name ?? string.Empty).IndexOf(search, StringComparison.OrdinalIgnoreCase) >= 0 ||
                   (description ?? string.Empty).IndexOf(search, StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private string DescribeKnight(KnightData knight)
        {
            if (string.IsNullOrEmpty(knight.Kind))
                return "종류 없음";

            var kind = FindKind(knight.Kind);
            return kind != null && !string.IsNullOrEmpty(kind.Name) ? kind.Name : knight.Kind;
        }

        private static string DescribeKind(CharacterKindData kind)
        {
            return kind.Id;
        }

        private int AddEntry<T>(List<T> entries, int selected) where T : CharacterStatBlock, new()
        {
            string baseName = typeof(T) == typeof(KnightData) ? NewKnightName : NewKindName;
            var entry = new T { Id = UniqueId(baseName), Name = baseName };

            // 새 기사는 고른 기사의 종류를 따라간다(같은 병종을 여럿 넣을 때 편하게).
            if (entry is KnightData knight && IsValidIndex(entries, selected) && entries[selected] is KnightData current)
                knight.Kind = current.Kind;

            int index = IsValidIndex(entries, selected) ? selected + 1 : entries.Count;
            entries.Insert(index, entry);
            MarkDirty();
            GUI.FocusControl(null);
            return index;
        }

        private int DuplicateEntry<T>(List<T> entries, int selected) where T : CharacterStatBlock, new()
        {
            var copy = CharacterDataJson.Clone(entries[selected]);
            copy.Id = UniqueId($"{entries[selected].Id} 복사");
            copy.Name = $"{entries[selected].Name} 복사";
            entries.Insert(selected + 1, copy);
            MarkDirty();
            GUI.FocusControl(null);
            return selected + 1;
        }

        private int DeleteEntry<T>(List<T> entries, int selected) where T : CharacterStatBlock
        {
            var entry = entries[selected];
            string message;
            if (entry is KnightData)
            {
                message = $"기사 «{entry.Name}»({entry.Id})를 지울까요? 다른 기사의 호흡 칸에서도 지웁니다. (저장 전에는 «다시 읽기»로 되돌릴 수 있습니다)";
            }
            else
            {
                int users = _knights.Knights.Count(knight => knight.Kind == entry.Id);
                message = $"종류 «{entry.Name}»({entry.Id})를 지울까요?" + (users > 0 ? $" 이 종류를 쓰는 기사 {users}명은 «없는 종류»가 됩니다." : string.Empty) +
                          " (저장 전에는 «다시 읽기»로 되돌릴 수 있습니다)";
            }

            if (!EditorUtility.DisplayDialog("캐릭터 데이터", message, "지우기", "취소"))
                return selected;

            entries.RemoveAt(selected);
            if (entry is KnightData)
            {
                foreach (var knight in _knights.Knights)
                    RemoveBond(knight, entry.Id);
            }

            MarkDirty();
            GUI.FocusControl(null);
            return Mathf.Min(selected, entries.Count - 1);
        }

        private static void RemoveBond(KnightData knight, string partnerId)
        {
            if (knight.BondSkill == null || !knight.BondSkill.Remove(partnerId))
                return;

            if (knight.BondSkill.Count == 0)
                knight.BondSkill = null;
        }

        private void ImportPeopleTable()
        {
            string path = PeopleTableImporter.DefaultPath;
            if (!File.Exists(path))
            {
                path = EditorUtility.OpenFilePanel("인물 배정표 데이터(JSON)", Path.GetDirectoryName(path) ?? string.Empty, "json");
                if (string.IsNullOrEmpty(path))
                    return;
            }

            try
            {
                var result = PeopleTableImporter.Import(File.ReadAllText(path), _kinds, _knights);
                if (result.Changed)
                    MarkDirty();

                EditorUtility.DisplayDialog("배정표에서 가져오기", result + (result.Changed ? "\n\n저장해야 파일에 남습니다." : string.Empty), "확인");
            }
            catch (Exception exception)
            {
                EditorUtility.DisplayDialog("배정표에서 가져오기", $"가져오지 못했습니다.\n{path}\n{exception.Message}", "확인");
            }
        }

        // ───────────── 오른쪽 칸 ─────────────

        private void DrawDetail<T>(List<T> entries, int selected) where T : CharacterStatBlock
        {
            using (new EditorGUILayout.VerticalScope())
            {
                if (!IsValidIndex(entries, selected))
                {
                    EditorGUILayout.HelpBox("왼쪽에서 고르거나 «+ 추가».", MessageType.Info);
                    return;
                }

                var entry = entries[selected];
                var knight = entry as KnightData;
                var kind = knight != null ? FindKind(knight.Kind) : null;

                _detailScroll = EditorGUILayout.BeginScrollView(_detailScroll);

                foreach (var issue in GetIssues().For(entry))
                    EditorGUILayout.HelpBox(issue.Message, issue.IsError ? MessageType.Error : MessageType.Warning);

                float oldLabelWidth = EditorGUIUtility.labelWidth;
                EditorGUIUtility.labelWidth = LabelWidth;
                try
                {
                    EditorGUI.BeginChangeCheck();

                    DrawHeader(entry, knight, kind);

                    var fields = CharacterStatFieldCatalog.For(entry.GetType());
                    CharacterStatGroup? currentGroup = null;
                    bool isExpanded = true;
                    foreach (var field in fields)
                    {
                        if (field.Stat.Group != currentGroup)
                        {
                            currentGroup = field.Stat.Group;
                            isExpanded = DrawGroupHeader(field.Stat.Group, knight != null, fields.Count(f => f.Stat.Group == field.Stat.Group));
                        }

                        if (!isExpanded)
                            continue;

                        if (field.IsMap)
                            DrawMapField(knight, field);
                        else
                            DrawStatRow(entry, field, field.IsSharedBlock ? kind : null);
                    }

                    if (EditorGUI.EndChangeCheck())
                        MarkDirty();
                }
                finally
                {
                    EditorGUIUtility.labelWidth = oldLabelWidth;
                }

                EditorGUILayout.Space(8f);
                EditorGUILayout.EndScrollView();
            }
        }

        private void DrawHeader(CharacterStatBlock entry, KnightData knight, CharacterKindData kind)
        {
            var idRow = EditorGUILayout.GetControlRect();
            var idRect = EditorGUI.PrefixLabel(idRow, new GUIContent("id",
                "캐릭터 인스펙터의 Data Id 가 가리키는 이름표. 고친 뒤 Enter 로 확정(다른 곳을 누르면 취소). 바꾸면 이 id 를 가리키는 호흡 · 종류 칸도 함께 바꾼다."));
            if (CommitTextField(idRect, entry, "id", entry.Id, out string newId))
                RenameId(entry, newId);

            entry.Name = EditorGUILayout.TextField("이름", entry.Name ?? string.Empty);

            if (knight != null)
                DrawKindPopup(knight);

            DrawPassivePopup(entry, knight != null ? kind : null);

            if (knight != null)
                DrawDispositionPopup(knight);

            EditorGUILayout.LabelField("메모");
            string memo = EditorGUILayout.TextArea(entry.Memo ?? string.Empty, GUILayout.MinHeight(34f));
            entry.Memo = string.IsNullOrEmpty(memo) ? null : memo;
        }

        private void DrawKindPopup(KnightData knight)
        {
            var labels = new List<string> { "(없음)" };
            var ids = new List<string> { string.Empty };
            foreach (var kind in _kinds.Kinds)
            {
                if (string.IsNullOrEmpty(kind.Id) || ids.Contains(kind.Id))
                    continue;

                labels.Add(string.IsNullOrEmpty(kind.Name) || kind.Name == kind.Id ? kind.Id : $"{kind.Name} · {kind.Id}");
                ids.Add(kind.Id);
            }

            int index = ids.IndexOf(knight.Kind ?? string.Empty);
            if (index < 0)
            {
                labels.Insert(1, $"! 없는 종류 «{knight.Kind}»");
                ids.Insert(1, knight.Kind);
                index = 1;
            }

            int picked = EditorGUILayout.Popup(new GUIContent("종류", "병종(1층 바탕값 · 패시브를 물려받음)"), index, labels.Select(label => new GUIContent(label)).ToArray());
            knight.Kind = ids[picked];
        }

        private static void DrawPassivePopup(CharacterStatBlock entry, CharacterKindData kindForKnight)
        {
            var labels = (string[])PassiveMenuForKind.Clone();
            if (kindForKnight != null || entry is KnightData)
                labels[0] = $"종류대로 ({CharacterStatFieldCatalog.EnumLabel(kindForKnight?.Passive ?? PassiveSkill.None)})";

            int index = Array.IndexOf(PassiveMenuValues, entry.Passive);
            int picked = EditorGUILayout.Popup(new GUIContent("패시브", "패시브 기술(임시 키 passive) — 패링 · 대시. 기사가 비우면 종류의 것."), Mathf.Max(0, index), labels);
            entry.Passive = PassiveMenuValues[picked];
        }

        private static void DrawDispositionPopup(KnightData knight)
        {
            // «없음»을 따로 두지 않는다 — 비움과 같은 뜻이라 JSON 에는 키를 적지 않는다.
            var value = knight.Disposition == KnightDisposition.None ? null : knight.Disposition;
            int index = Mathf.Max(0, Array.IndexOf(DispositionMenuValues, value));
            int picked = EditorGUILayout.Popup(new GUIContent("성향",
                "성향(임시 키 disposition) — 표적 고르기 · 물러섬만 기울인다(능력치 ✗). 비우면 성향 없이 옛 규칙(가장 알맞은 가까운 적 · 물러서지 않음)."),
                index, DispositionMenu);
            knight.Disposition = DispositionMenuValues[picked];
        }

        private bool DrawGroupHeader(CharacterStatGroup group, bool isKnight, int fieldCount)
        {
            // 접기는 데이터를 바꾸지 않으므로 «바뀜»으로 세지 않는다.
            bool changedBefore = GUI.changed;
            bool isExpanded = !_collapsedGroups.Contains(group);

            EditorGUILayout.Space(4f);
            bool newExpanded = EditorGUILayout.Foldout(isExpanded, $"{CharacterStatFieldCatalog.GroupLabel(group, isKnight)}   {fieldCount}칸", true, _styles.GroupFoldout);
            if (newExpanded != isExpanded)
            {
                if (newExpanded)
                    _collapsedGroups.Remove(group);
                else
                    _collapsedGroups.Add(group);
            }

            GUI.changed = changedBefore;
            return newExpanded;
        }

        private void DrawStatRow(CharacterStatBlock entry, CharacterStatField field, CharacterKindData kind)
        {
            object value = field.Field.GetValue(entry);
            string fallbackText = DescribeFallback(field, kind, out object fallbackValue);

            var row = EditorGUILayout.GetControlRect();
            float x = row.x + 6f;
            var labelRect = new Rect(x, row.y, LabelWidth, row.height);
            var keyRect = new Rect(labelRect.xMax, row.y, KeyWidth, row.height);
            var toggleRect = new Rect(keyRect.xMax, row.y, 18f, row.height);
            var badgeRect = new Rect(row.xMax - BadgeWidth, row.y, BadgeWidth, row.height);
            var valueRect = new Rect(toggleRect.xMax + 2f, row.y, Mathf.Max(20f, badgeRect.x - toggleRect.xMax - 8f), row.height);

            GUI.Label(labelRect, new GUIContent(field.Stat.Label, BuildTooltip(field, fallbackText)));
            GUI.Label(keyRect, field.JsonKey, _styles.KeyLabel);

            bool hasValue = value != null;
            bool wantsValue = GUI.Toggle(toggleRect, hasValue, new GUIContent(string.Empty, hasValue ? "끄면 비운다" : "켜면 값을 넣는다"));
            if (wantsValue != hasValue)
            {
                value = wantsValue ? InitialValue(field, fallbackValue) : null;
                field.Field.SetValue(entry, value);
            }

            if (value != null)
            {
                object edited = DrawValue(valueRect, field, value);
                if (!Equals(edited, value))
                    field.Field.SetValue(entry, edited);
            }
            else
            {
                GUI.Label(valueRect, fallbackText, _styles.Fallback);
            }

            DrawBadge(badgeRect, field.Stat);
        }

        private object DrawValue(Rect rect, CharacterStatField field, object value)
        {
            var stat = field.Stat;

            if (field.ValueType == typeof(int))
            {
                int number = (int)value;
                if (!float.IsInfinity(stat.Max) && stat.Max - stat.Min <= 200f)
                    return EditorGUI.IntSlider(rect, number, Mathf.CeilToInt(stat.Min), Mathf.FloorToInt(stat.Max));

                return Mathf.Max(Mathf.CeilToInt(stat.Min), EditorGUI.IntField(rect, number));
            }

            if (field.ValueType == typeof(float))
            {
                float number = EditorGUI.FloatField(rect, (float)value);
                if (float.IsNaN(number))
                    return value;
                return Mathf.Clamp(number, stat.Min, stat.Max);
            }

            if (field.ValueType.IsEnum)
            {
                var values = Enum.GetValues(field.ValueType);
                var labels = values.Cast<object>().Select(CharacterStatFieldCatalog.EnumLabel).ToArray();
                int index = Mathf.Max(0, Array.IndexOf(values, value));
                return values.GetValue(EditorGUI.Popup(rect, index, labels));
            }

            GUI.Label(rect, CharacterStatFieldCatalog.FormatValue(value));
            return value;
        }

        private void DrawMapField(KnightData knight, CharacterStatField field)
        {
            if (knight == null)
                return;

            var map = (Dictionary<string, int>)field.Field.GetValue(knight);
            var stat = field.Stat;
            int min = Mathf.CeilToInt(stat.Min);
            int max = Mathf.FloorToInt(stat.Max);
            string defaultText = stat.HasDefault ? CharacterStatFieldCatalog.FormatValue(field.DefaultValue) : "아직 없음";

            var row = EditorGUILayout.GetControlRect();
            float x = row.x + 6f;
            var labelRect = new Rect(x, row.y, LabelWidth, row.height);
            var keyRect = new Rect(labelRect.xMax, row.y, KeyWidth, row.height);
            var addRect = new Rect(keyRect.xMax, row.y, 60f, row.height);
            var infoRect = new Rect(addRect.xMax + 6f, row.y, Mathf.Max(20f, row.xMax - BadgeWidth - addRect.xMax - 12f), row.height);
            var badgeRect = new Rect(row.xMax - BadgeWidth, row.y, BadgeWidth, row.height);

            GUI.Label(labelRect, new GUIContent(stat.Label, BuildTooltip(field, $"목록에 없는 짝 · 콘텐츠 → {defaultText}")));
            GUI.Label(keyRect, field.JsonKey, _styles.KeyLabel);
            GUI.Label(infoRect, $"{map?.Count ?? 0}개 (없으면 {defaultText})", _styles.Fallback);
            DrawBadge(badgeRect, stat);

            if (GUI.Button(addRect, "+ 더하기"))
            {
                string key = NewMapKey(field, knight, map);
                if (key != null)
                {
                    map ??= new Dictionary<string, int>();
                    map[key] = Mathf.Clamp(stat.HasDefault ? (int)stat.Default : min, min, max);
                    field.Field.SetValue(knight, map);
                    GUI.changed = true;
                }
                else
                {
                    ShowNotification(new GUIContent("더할 수 있는 짝이 없습니다"));
                }
            }

            if (map == null)
                return;

            string removeKey = null;
            string renameFrom = null;
            string renameTo = null;
            foreach (var key in map.Keys.ToList())
            {
                var entryRow = EditorGUILayout.GetControlRect();
                var entryKeyRect = new Rect(entryRow.x + 6f + LabelWidth, entryRow.y, KeyWidth + 18f, entryRow.height);
                var removeRect = new Rect(entryRow.xMax - BadgeWidth, entryRow.y, 22f, entryRow.height);
                var sliderRect = new Rect(entryKeyRect.xMax + 4f, entryRow.y, Mathf.Max(20f, removeRect.x - entryKeyRect.xMax - 10f), entryRow.height);

                string newKey = key;
                if (stat.MapKey == CharacterStatMapKey.KnightId)
                    newKey = DrawPartnerPopup(entryKeyRect, knight, map, key);
                else if (CommitTextField(entryKeyRect, knight, $"{field.JsonKey}/{key}", key, out string typedKey))
                    newKey = typedKey.Trim();

                if (newKey != key && !string.IsNullOrEmpty(newKey) && !map.ContainsKey(newKey))
                {
                    renameFrom = key;
                    renameTo = newKey;
                }

                int newValue = EditorGUI.IntSlider(sliderRect, map[key], min, max);
                if (newValue != map[key])
                    map[key] = newValue;

                if (GUI.Button(removeRect, new GUIContent("−", "이 줄을 지운다")))
                    removeKey = key;
            }

            if (renameFrom != null)
            {
                int value = map[renameFrom];
                map.Remove(renameFrom);
                map[renameTo] = value;
                GUI.changed = true;
            }

            if (removeKey != null)
            {
                map.Remove(removeKey);
                GUI.changed = true;
            }

            if (map.Count == 0)
                field.Field.SetValue(knight, null);
        }

        // 호흡의 짝: 다른 기사 가운데 아직 목록에 없는 기사(+ 지금 짝)를 고른다.
        private string DrawPartnerPopup(Rect rect, KnightData self, Dictionary<string, int> map, string currentKey)
        {
            var ids = new List<string> { currentKey };
            var labels = new List<string> { KnightLabel(currentKey) };
            foreach (var other in _knights.Knights)
            {
                if (string.IsNullOrEmpty(other.Id) || other == self || other.Id == currentKey || map.ContainsKey(other.Id) || ids.Contains(other.Id))
                    continue;

                ids.Add(other.Id);
                labels.Add(KnightLabel(other.Id));
            }

            int picked = EditorGUI.Popup(rect, 0, labels.ToArray());
            return ids[picked];
        }

        private string KnightLabel(string knightId)
        {
            var knight = _knights.Knights.FirstOrDefault(entry => entry.Id == knightId);
            if (knight == null)
                return $"! {knightId}";

            return string.IsNullOrEmpty(knight.Name) || knight.Name == knight.Id ? knight.Id : $"{knight.Name} ({knight.Id})";
        }

        private string NewMapKey(CharacterStatField field, KnightData knight, Dictionary<string, int> map)
        {
            if (field.Stat.MapKey == CharacterStatMapKey.KnightId)
            {
                return _knights.Knights
                    .Select(other => other.Id)
                    .FirstOrDefault(id => !string.IsNullOrEmpty(id) && id != knight.Id && (map == null || !map.ContainsKey(id)));
            }

            const string baseKey = "새 콘텐츠";
            string key = baseKey;
            for (int n = 2; map != null && map.ContainsKey(key); n++)
                key = $"{baseKey} {n}";
            return key;
        }

        private void DrawBadge(Rect rect, CharacterStatAttribute stat)
        {
            if (stat.UsedInBattle)
                GUI.Label(rect, new GUIContent("전투", "지금 유니티 전투 시뮬이 읽는 칸"), _styles.BadgeBattle);
            else if (stat.FormulaReady)
                GUI.Label(rect, new GUIContent("칸+식", "통에서 판정을 받아 쓰는 식까지 넣어도 되는 칸(아직 유니티 전투는 읽지 않음)"), _styles.BadgeFormula);
            else
                GUI.Label(rect, new GUIContent("칸만", "값만 받아 둔다(식은 통에서 판정 뒤)"), _styles.BadgeSlot);
        }

        // 빈 칸일 때 게임이 대신 쓰는 값. 기사의 1층 · 유니티 전용 = 종류 값 → 칸 정의의 «없을 때» → 인스펙터 값.
        private static string DescribeFallback(CharacterStatField field, CharacterKindData kind, out object fallbackValue)
        {
            fallbackValue = kind != null ? field.Field.GetValue(kind) : null;
            if (fallbackValue != null)
                return $"비움 → 종류 값 {CharacterStatFieldCatalog.FormatValue(fallbackValue)}";

            fallbackValue = field.DefaultValue;
            if (fallbackValue != null)
                return $"비움 → {CharacterStatFieldCatalog.FormatValue(fallbackValue)}";

            return field.Stat.UsedInBattle ? "비움 → 캐릭터 인스펙터 값" : "비움 → 아직 없음";
        }

        private static object InitialValue(CharacterStatField field, object fallbackValue)
        {
            if (fallbackValue != null)
                return fallbackValue;

            if (field.ValueType == typeof(int))
                return Mathf.Max(0, Mathf.CeilToInt(field.Stat.Min));
            if (field.ValueType == typeof(float))
                return Mathf.Max(0f, field.Stat.Min);
            if (field.ValueType.IsEnum)
                return Enum.GetValues(field.ValueType).GetValue(0);
            return null;
        }

        private static string BuildTooltip(CharacterStatField field, string fallbackText)
        {
            var stat = field.Stat;
            var text = new StringBuilder(stat.Meaning);
            if (!string.IsNullOrEmpty(stat.Note))
                text.Append('\n').Append(stat.Note);

            if (field.ValueType == typeof(int) || field.ValueType == typeof(float))
            {
                string max = float.IsInfinity(stat.Max) ? string.Empty : CharacterStatFieldCatalog.FormatValue(stat.Max);
                text.Append($"\n범위 {CharacterStatFieldCatalog.FormatValue(stat.Min)}~{max}");
            }

            text.Append('\n').Append(fallbackText);
            return text.ToString();
        }

        // ───────────── id ─────────────

        /// <summary>
        /// Enter 로만 확정하는 글 칸. 고치는 중인 글은 (줄, 칸)에 묶어 두므로 다른 줄을 골라도 옮겨 붙지 않고, 다른 곳을 누르면 취소된다.
        /// 고치는 동안에는 «바뀜»으로 세지 않는다. 확정했으면 true 와 글.
        /// </summary>
        private bool CommitTextField(Rect rect, object owner, string slot, string current, out string committed)
        {
            committed = current;
            string controlName = $"CharacterData.{slot}";
            bool isEditingThis = GUI.GetNameOfFocusedControl() == controlName && ReferenceEquals(_editOwner, owner) && _editSlot == slot;

            // Enter 는 글 칸이 먼저 먹기 전에 본다.
            var currentEvent = Event.current;
            if (isEditingThis && currentEvent.type == EventType.KeyDown &&
                (currentEvent.keyCode == KeyCode.Return || currentEvent.keyCode == KeyCode.KeypadEnter))
            {
                committed = _editText ?? current;
                _editOwner = null;
                GUI.FocusControl(null);
                currentEvent.Use();
                return committed != current;
            }

            bool changedBefore = GUI.changed;
            GUI.SetNextControlName(controlName);
            string typed = EditorGUI.TextField(rect, isEditingThis ? _editText : current ?? string.Empty);
            GUI.changed = changedBefore;

            if (GUI.GetNameOfFocusedControl() == controlName)
            {
                if (!isEditingThis)
                {
                    // 이 칸에 막 들어왔다(다른 줄의 고치던 글은 버린다).
                    _editOwner = owner;
                    _editSlot = slot;
                    _editText = current;
                }
                else
                {
                    _editText = typed;
                }
            }

            return false;
        }

        private void RenameId(CharacterStatBlock entry, string requestedId)
        {
            string newId = (requestedId ?? string.Empty).Trim();
            if (newId == entry.Id)
                return;

            if (string.IsNullOrEmpty(newId))
            {
                ShowNotification(new GUIContent("id 는 비울 수 없습니다"));
                return;
            }

            if (IdExists(newId))
            {
                EditorUtility.DisplayDialog("캐릭터 데이터", $"id «{newId}» 는 이미 있습니다(기사 · 종류를 합쳐 겹치지 않게).", "확인");
                GUIUtility.ExitGUI();
            }

            string oldId = entry.Id;
            entry.Id = newId;

            if (entry is KnightData)
            {
                foreach (var knight in _knights.Knights)
                {
                    if (knight.BondSkill != null && knight.BondSkill.TryGetValue(oldId, out int value))
                    {
                        knight.BondSkill.Remove(oldId);
                        knight.BondSkill[newId] = value;
                    }
                }
            }
            else
            {
                foreach (var knight in _knights.Knights)
                {
                    if (knight.Kind == oldId)
                        knight.Kind = newId;
                }
            }

            GUI.changed = true;
        }

        private bool IdExists(string id) => _knights.Knights.Any(entry => entry.Id == id) || _kinds.Kinds.Any(entry => entry.Id == id);

        private string UniqueId(string baseId)
        {
            string id = baseId;
            for (int n = 2; IdExists(id); n++)
                id = $"{baseId} {n}";
            return id;
        }

        private CharacterKindData FindKind(string kindId)
        {
            return string.IsNullOrEmpty(kindId) ? null : _kinds.Kinds.FirstOrDefault(kind => kind.Id == kindId);
        }

        private static bool IsValidIndex<T>(List<T> entries, int index) => index >= 0 && index < entries.Count;

        private sealed class Styles
        {
            public readonly GUIStyle ListRow = new GUIStyle(EditorStyles.label) { padding = new RectOffset(2, 2, 2, 2), clipping = TextClipping.Clip };
            public readonly GUIStyle ListRowSub = new GUIStyle(EditorStyles.miniLabel) { alignment = TextAnchor.MiddleRight, clipping = TextClipping.Clip };
            public readonly GUIStyle KeyLabel = new GUIStyle(EditorStyles.miniLabel) { normal = { textColor = new Color(0.55f, 0.55f, 0.55f) } };
            public readonly GUIStyle Fallback = new GUIStyle(EditorStyles.label) { fontStyle = FontStyle.Italic, normal = { textColor = new Color(0.5f, 0.5f, 0.5f) } };
            public readonly GUIStyle Hint = new GUIStyle(EditorStyles.miniLabel) { wordWrap = true };
            public readonly GUIStyle GroupFoldout = new GUIStyle(EditorStyles.foldout) { fontStyle = FontStyle.Bold };
            public readonly GUIStyle ErrorLabel = new GUIStyle(EditorStyles.label) { normal = { textColor = new Color(0.9f, 0.3f, 0.3f) } };
            public readonly GUIStyle WarningLabel = new GUIStyle(EditorStyles.label) { normal = { textColor = new Color(0.9f, 0.65f, 0.2f) } };
            public readonly GUIStyle BadgeBattle = Badge(new Color(0.35f, 0.75f, 0.4f));
            public readonly GUIStyle BadgeFormula = Badge(new Color(0.4f, 0.6f, 0.95f));
            public readonly GUIStyle BadgeSlot = Badge(new Color(0.55f, 0.55f, 0.55f));
            public readonly Color SelectionColor = new Color(0.24f, 0.48f, 0.9f, 0.35f);

            private static GUIStyle Badge(Color color) =>
                new GUIStyle(EditorStyles.miniLabel) { alignment = TextAnchor.MiddleCenter, normal = { textColor = color } };
        }
    }
}
