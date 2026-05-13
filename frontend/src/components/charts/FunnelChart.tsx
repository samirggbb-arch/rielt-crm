import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import type { FunnelData } from '@/types/analytics'

interface Props { data: FunnelData }

export function FunnelChart({ data }: Props) {
  const chartData = [
    { name: 'Заявка', value: data.inquiry },
    { name: 'Показ', value: data.viewing },
    { name: 'Предложение', value: data.offer },
    { name: 'Закрыт', value: data.closed },
  ]

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
      <h3 className="text-sm font-medium text-gray-700 mb-4">Воронка сделок</h3>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="name" tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} />
          <Tooltip />
          <Bar dataKey="value" fill="#2563eb" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
