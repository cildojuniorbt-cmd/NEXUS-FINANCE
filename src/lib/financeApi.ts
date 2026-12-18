// Gravação de entradas e empresas no Supabase (RLS garante que cada usuário só mexe no que é dele).
import type { SupabaseClient } from '@supabase/supabase-js'

export type IncomeInput = { description: string; amount: number; category: string; income_date: string; business_id: string | null; notes: string | null }
export type BusinessInput = { name: string; kind: string; document: string | null; notes: string | null }

export async function saveIncome(sb: SupabaseClient, userId: string, data: IncomeInput, id?: string | null) {
  if (!(data.amount > 0) || !data.description.trim()) return { error: { message: 'Informe a descrição e um valor maior que zero.' } }
  const row = { ...data, description: data.description.trim(), notes: data.notes?.trim() || null }
  return id
    ? sb.from('incomes').update(row).eq('id', id).eq('user_id', userId)
    : sb.from('incomes').insert({ user_id: userId, ...row })
}
export const deleteIncome = (sb: SupabaseClient, userId: string, id: string) => sb.from('incomes').delete().eq('id', id).eq('user_id', userId)

export async function saveBusiness(sb: SupabaseClient, userId: string, data: BusinessInput, id?: string | null) {
  if (!data.name.trim()) return { data: null, error: { message: 'Informe o nome da empresa.' } }
  const row = { name: data.name.trim(), kind: data.kind || 'empresa', document: data.document?.trim() || null, notes: data.notes?.trim() || null, updated_at: new Date().toISOString() }
  return id
    ? sb.from('businesses').update(row).eq('id', id).eq('user_id', userId).select('id').single()
    : sb.from('businesses').insert({ user_id: userId, ...row }).select('id').single()
}
export const deleteBusiness = (sb: SupabaseClient, userId: string, id: string) => sb.from('businesses').delete().eq('id', id).eq('user_id', userId)
