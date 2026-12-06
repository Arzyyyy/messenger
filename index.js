import {
    chat,
    eventSource,
    event_types,
    setExtensionPrompt,
    extension_prompt_types,
    extension_prompt_roles,
} from '../../../../script.js';
import { getContext } from '../../../extensions.js';

const MODULE_NAME = 'messenger_overlay';
let isModalOpen = false;

// Текст системной инструкции, активной только при открытом мессенджере
const MESSENGER_SYSTEM_PROMPT =
    'System Note: You are currently texting the user in a mobile messenger app. ' +
    'Reply ONLY with short, casual text messages. Do NOT use asterisks, actions, ' +
    'narrative descriptions, or long paragraphs.';

/**
 * Включает или выключает инъекцию промпта в контекст генерации
 */
function updateExtensionPrompt(active) {
    if (active) {
        setExtensionPrompt(
            MODULE_NAME,
            MESSENGER_SYSTEM_PROMPT,
            extension_prompt_types.IN_PROMPT, // Вставляется в системный промпт / перед историей
            1,                                // Глубина (depth)
            false,                            // scan (не сканировать World Info повторно)
            extension_prompt_roles.SYSTEM     // Роль: SYSTEM
        );
    } else {
        // Пустая строка удаляет инъекцию из контекста
        setExtensionPrompt(MODULE_NAME, '', extension_prompt_types.IN_PROMPT, 0);
    }
}

/**
 * Рендерит сообщения из глобального массива chat
 */
function renderMessages() {
    const container = document.getElementById('mo-messages-container');
    if (!container) return;

    // Обновляем заголовок именем текущего персонажа
    const context = getContext();
    const titleEl = document.getElementById('mo-header-title');
    if (titleEl) {
        titleEl.textContent = context.name2 || 'Чат';
    }

    container.innerHTML = '';

    if (!Array.isArray(chat) || chat.length === 0) {
        container.innerHTML = '<div class="mo-empty">Нет сообщений</div>';
        return;
    }

    chat.forEach((msg) => {
        // Пропускаем скрытые системные сообщения
        if (msg.is_system) return;

        const isUser = Boolean(msg.is_user);
        const bubbleWrapper = document.createElement('div');
        bubbleWrapper.className = `mo-msg-row ${isUser ? 'mo-user' : 'mo-char'}`;

        const bubble = document.createElement('div');
        bubble.className = 'mo-bubble';
        // Используем textContent для защиты от XSS; переводы строк сохраняются через CSS white-space: pre-wrap
        bubble.textContent = msg.mes || '';

        const meta = document.createElement('div');
        meta.className = 'mo-meta';
        meta.textContent = msg.send_date || '';

        bubbleWrapper.appendChild(bubble);
        if (msg.send_date) {
            bubbleWrapper.appendChild(meta);
        }
        container.appendChild(bubbleWrapper);
    });

    // Автоскролл вниз
    container.scrollTop = container.scrollHeight;
}

/**
 * Отправка сообщения через стандартный интерфейс SillyTavern
 */
function sendMessageToST() {
    const input = document.getElementById('mo-input');
    if (!input) return;

    const text = input.value.trim();
    if (!text) return;

    const stTextarea = document.getElementById('send_textarea');
    const stSendBtn = document.getElementById('send_but');

    if (stTextarea && stSendBtn) {
        stTextarea.value = text;
        // Уведомляем слушатели ST об изменении текста (авто-ресайз, счетчик токенов)
        stTextarea.dispatchEvent(new Event('input', { bubbles: true }));
        // Имитируем клик по стандартной кнопке отправки
        stSendBtn.click();
        input.value = '';
    } else {
        console.error('[Messenger Overlay] Не найдены элементы #send_textarea или #send_but');
    }
}

/**
 * Открытие / закрытие модального окна
 */
function toggleModal(forceState) {
    const overlay = document.getElementById('mo-overlay');
    if (!overlay) return;

    isModalOpen = typeof forceState === 'boolean' ? forceState : !isModalOpen;

    if (isModalOpen) {
        overlay.classList.remove('mo-hidden');
        updateExtensionPrompt(true);
        renderMessages();
        document.getElementById('mo-input')?.focus();
    } else {
        overlay.classList.add('mo-hidden');
        updateExtensionPrompt(false);
    }
}

/**
 * Создание DOM-элементов модального окна и кнопки в панели инструментов
 */
function initUI() {
    // 1. Кнопка в панели расширений (рядом с полем ввода ST)
    const extensionsMenu = document.getElementById('extensionsMenu');
    if (extensionsMenu && !document.getElementById('mo-toolbar-btn')) {
        const menuItem = document.createElement('div');
        menuItem.id = 'mo-toolbar-btn';
        menuItem.className = 'list-group-item flex-container flexGap5 interactable';
        menuItem.innerHTML = `
            <i class="fa-solid fa-comments"></i>
            <span>Мессенджер</span>
        `;
        menuItem.addEventListener('click', () => toggleModal(true));
        extensionsMenu.appendChild(menuItem);
    }

    // 2. Модальное окно поверх экрана
    if (!document.getElementById('mo-overlay')) {
        const overlay = document.createElement('div');
        overlay.id = 'mo-overlay';
        overlay.className = 'mo-hidden';
        overlay.innerHTML = `
            <div class="mo-window">
                <div class="mo-header">
                    <span id="mo-header-title">Мессенджер</span>
                    <button id="mo-close-btn" title="Закрыть">&times;</button>
                </div>
                <div id="mo-messages-container" class="mo-messages"></div>
                <div class="mo-footer">
                    <textarea id="mo-input" rows="1" placeholder="Написать сообщение..."></textarea>
                    <button id="mo-send-btn" title="Отправить">
                        <i class="fa-solid fa-paper-plane"></i>
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        // Закрытие по кнопке и клику вне окна
        document.getElementById('mo-close-btn').addEventListener('click', () => toggleModal(false));
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) toggleModal(false);
        });

        // Отправка по кнопке и по Enter (Shift+Enter — перенос строки)
        document.getElementById('mo-send-btn').addEventListener('click', sendMessageToST);
        document.getElementById('mo-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessageToST();
            }
        });
    }
}

/**
 * Инициализация расширения после загрузки приложения
 */
jQuery(async () => {
    initUI();

    const onChatUpdated = () => {
        if (isModalOpen) {
            renderMessages();
        }
    };

    // Подписка на события SillyTavern
    eventSource.on(event_types.MESSAGE_SENT, onChatUpdated);
    eventSource.on(event_types.MESSAGE_RECEIVED, onChatUpdated);
    // Дополнительно: обновление при переключении чата или удалении/редактировании сообщений
    eventSource.on(event_types.CHAT_CHANGED, onChatUpdated);
    eventSource.on(event_types.MESSAGE_DELETED, onChatUpdated);
    eventSource.on(event_types.MESSAGE_EDITED, onChatUpdated);
});