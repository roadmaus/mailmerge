import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from '@/app/layout'
import ExportPage from '@/pages/export-page'
import ImportPage from '@/pages/import-page'
import KontaktePage from '@/pages/kontakte-page'
import ListenPage from '@/pages/listen-page'
import SettingsPage from '@/pages/settings-page'
import UmschlaegePage from '@/pages/umschlaege'
import UmschlagEditorPage from '@/pages/umschlag-editor'
import LabelEditorPage from '@/pages/label-editor'
import MailPage from '@/pages/mail-page'
import MailEditorPage from '@/pages/mail-editor'
import LetterEditorPage from '@/pages/letter-editor'
import MetrikenPage from '@/pages/metriken-page'

export default function AppRouter() {
  return (
    <Routes>
      <Route element={<AppLayout />} path="/">
        <Route element={<Navigate replace to="/kontakte" />} index />
        <Route element={<KontaktePage />} path="kontakte" />
        <Route element={<ListenPage />} path="listen" />
        <Route element={<ImportPage />} path="import" />
        <Route element={<ExportPage />} path="export" />
        <Route element={<UmschlaegePage />} path="umschlaege" />
        <Route element={<UmschlagEditorPage />} path="umschlaege/:id" />
        <Route element={<LabelEditorPage />} path="etiketten/:id" />
        <Route element={<LetterEditorPage />} path="briefe/:id" />
        <Route element={<MailPage />} path="mail" />
        <Route element={<MailEditorPage />} path="mail/:id" />
        <Route element={<MetrikenPage />} path="metriken" />
        <Route element={<SettingsPage />} path="einstellungen" />
      </Route>
    </Routes>
  )
}
