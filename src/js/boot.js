/* Тема до отрисовки интерфейса — без вспышки светлого фона */
try { var c = JSON.parse(localStorage.getItem('frontpos-lite:theme') || 'null'); if (c === 'dark') document.documentElement.classList.add('dark'); } catch (e) { /* */ }
