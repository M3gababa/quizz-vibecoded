import { createRouter, createWebHistory } from 'vue-router'
import PlayerView from './views/PlayerView.vue'
import AdminView from './views/AdminView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: PlayerView },
    { path: '/admin', component: AdminView },
  ],
})

export default router
