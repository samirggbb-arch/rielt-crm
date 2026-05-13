import { Button } from '@/components/ui/Button'

interface Props { onClose: () => void }

export function GoogleSyncModal({ onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-br from-[#4285F4] to-[#1a73e8] px-6 py-5 text-white">
          <div className="flex items-center gap-3 mb-2">
            {/* Google Calendar icon approximation */}
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20">
              <svg viewBox="0 0 24 24" className="h-6 w-6 fill-white">
                <path d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"/>
              </svg>
            </div>
            <div>
              <h2 className="text-base font-bold">Google Calendar</h2>
              <p className="text-xs text-white/80">Синхронизация календаря</p>
            </div>
          </div>
        </div>

        <div className="px-6 py-5">
          <div className="mb-4 flex items-start gap-3 rounded-xl bg-amber-50 border border-amber-200 p-3">
            <span className="mt-0.5 text-amber-500 text-base">⏳</span>
            <div>
              <p className="text-sm font-semibold text-amber-800">Скоро будет доступно</p>
              <p className="text-xs text-amber-700 mt-0.5">
                Синхронизация с Google Calendar в разработке и появится в следующем обновлении.
              </p>
            </div>
          </div>

          <p className="text-sm text-gray-600 mb-4">После подключения будут доступны:</p>
          <ul className="space-y-2 mb-5">
            {[
              'Двусторонняя синхронизация задач',
              'Импорт событий из Google Calendar',
              'Уведомления в Google Meet/Gmail',
              'Синхронизация показов объектов',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2 text-sm text-gray-700">
                <span className="h-4 w-4 shrink-0 rounded-full bg-blue-100 text-blue-600 text-[10px] flex items-center justify-center font-bold">✓</span>
                {item}
              </li>
            ))}
          </ul>

          <div className="flex gap-3">
            <Button
              disabled
              className="flex-1 opacity-60 cursor-not-allowed"
            >
              Подключить Google
            </Button>
            <Button variant="secondary" onClick={onClose} className="flex-1">
              Закрыть
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
