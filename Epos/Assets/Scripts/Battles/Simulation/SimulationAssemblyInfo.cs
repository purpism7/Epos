using System.Runtime.CompilerServices;

// 시험(Assets/Editor/Tests — Assembly-CSharp-Editor)이 시뮬 유닛을 직접 만들고 상태를 맞춰 볼 수 있게 internal 을 연다.
// 게임 코드는 여전히 BattleSimulation 을 거쳐서만 유닛 상태를 바꾼다.
[assembly: InternalsVisibleTo("Assembly-CSharp-Editor")]
