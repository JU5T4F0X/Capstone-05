<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

class PromosiRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('is_active')) {
            $raw = $this->input('is_active');
            if (is_string($raw)) {
                $normalized = in_array(strtolower($raw), ['1', 'true', 'yes', 'on', 'active', 'aktif'], true);
                $this->merge(['is_active' => $normalized]);
            }
        }
    }

    public function rules(): array
    {
        $isUpdate = $this->isMethod('PUT') || $this->isMethod('PATCH') || $this->route('id') !== null;

        $rules = [
            'judul' => [$isUpdate ? 'sometimes' : 'required', 'required', 'string', 'max:255'],
            'mitra' => ['nullable', 'string', 'max:255'],
            'kategori' => ['nullable', 'string', 'max:100'],
            'deskripsi' => ['nullable', 'string', 'max:2000'],
            'benefit_voucher' => ['nullable', 'string', 'max:255'],
            'harga_promo' => ['nullable', 'string', 'max:120'],
            'jadwal_promo' => ['nullable', 'string', 'max:180'],
            'lokasi' => ['nullable', 'string', 'max:255'],
            'kontak_rsvp' => ['nullable', 'string', 'max:100'],
            'cta_label' => ['nullable', 'string', 'max:80'],
            'cta_url' => ['nullable', 'string', 'max:500'],
            'urutan' => ['nullable', 'integer', 'min:1', 'max:999'],
            'is_active' => ['nullable', 'boolean'],
            'poster' => ['nullable'],
        ];

        if ($this->hasFile('poster')) {
            $rules['poster'] = ['nullable', 'image', 'mimes:jpeg,png,jpg,webp', 'max:5120'];
        } else {
            $rules['poster'] = ['nullable', 'string', 'max:500'];
        }

        return $rules;
    }

    public function messages(): array
    {
        return [
            'judul.required' => 'Judul promosi wajib diisi.',
            'judul.max' => 'Judul promosi maksimal 255 karakter.',
            'urutan.integer' => 'Urutan tampil harus berupa angka bulat.',
            'urutan.min' => 'Urutan tampil minimal bernilai 1.',
            'poster.image' => 'File poster harus berupa gambar valid (JPEG, PNG, JPG, WebP).',
            'poster.mimes' => 'Format poster yang didukung hanya JPEG, PNG, JPG, atau WebP.',
            'poster.max' => 'Ukuran file poster maksimal adalah 5MB.',
        ];
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'success' => false,
            'message' => 'Validasi data promosi gagal. Periksa kembali formulir yang diisi.',
            'errors' => $validator->errors(),
        ], 422));
    }
}
