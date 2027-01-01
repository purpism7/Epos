using System;
using UnityEngine;
using UnityEngine.EventSystems;

namespace Battles.Setup
{
    /// <summary>끌 수 있는 것에 붙인다: 끌기 시작 · 움직임 · 놓음을 그대로 알린다(무엇을 끄는지는 모른다). 누르기(Button)와 한 오브젝트에 함께 쓴다.</summary>
    [DisallowMultipleComponent]
    public sealed class SetupDragSource : MonoBehaviour, IBeginDragHandler, IDragHandler, IEndDragHandler
    {
        public event Action<SetupDragSource, PointerEventData> Began;
        public event Action<PointerEventData> Moved;
        public event Action<PointerEventData> Ended;

        public void OnBeginDrag(PointerEventData eventData) => Began?.Invoke(this, eventData);

        public void OnDrag(PointerEventData eventData)
        {
            // 누르다 손가락이 조금 떨린 것은 누르기로 남긴다. 한 번 벗어난 뒤에는 돌아와 놓아도 누른 것이 아니다.
            if (!RectTransformUtility.RectangleContainsScreenPoint((RectTransform)transform, eventData.position, eventData.pressEventCamera))
                eventData.eligibleForClick = false;

            Moved?.Invoke(eventData);
        }

        public void OnEndDrag(PointerEventData eventData) => Ended?.Invoke(eventData);
    }
}
