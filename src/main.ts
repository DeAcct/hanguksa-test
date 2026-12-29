import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { router } from './router'
import App from './App.vue'
import './styles/base.css'
import './styles/layout.css'

createApp(App).use(createPinia()).use(router).mount('#app')
