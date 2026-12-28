<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\PromosiRequest;
use App\Http\Resources\PromosiResource;
use App\Models\Promosi;
use App\Services\PromosiService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PromosiController extends Controller
{
    public function __construct(
        private readonly PromosiService $promosiService
    ) {
    }

    /**
     * Daftar promosi.
     * Pemain/publik hanya menerima promosi yang berstatus aktif (is_active = true).
     * Admin yang menyertakan parameter ?all=1 atau filter ?status= dapat melihat seluruh promosi.
     */
    public function index(Request $request): JsonResponse
    {
        $user = auth('sanctum')->user();
        $isAdmin = $user && method_exists($user, 'isAdmin') && $user->isAdmin();
        $includeInactive = $isAdmin && ($request->boolean('all') || $request->filled('status'));

        $items = $this->promosiService->listPromotions(
            $request->only(['q', 'status', 'kategori']),
            $includeInactive
        );

        return response()->json([
            'success' => true,
            'message' => 'Daftar promosi berhasil dimuat.',
            'data' => PromosiResource::collection($items)->resolve(),
        ]);
    }

    /**
     * Detail satu promosi berdasarkan ID.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $user = auth('sanctum')->user();
        $isAdmin = $user && method_exists($user, 'isAdmin') && $user->isAdmin();

        $promosi = Promosi::find($id);

        if (! $promosi || (! $promosi->is_active && ! $isAdmin)) {
            return response()->json([
                'success' => false,
                'message' => 'Data promosi tidak ditemukan.',
            ], 404);
        }

        return response()->json([
            'success' => true,
            'message' => 'Detail promosi berhasil dimuat.',
            'data' => (new PromosiResource($promosi))->resolve(),
        ]);
    }

    /**
     * Tambah promosi baru (Admin).
     */
    public function store(PromosiRequest $request): JsonResponse
    {
        $promosi = $this->promosiService->createPromotion(
            $request->validated(),
            $request->file('poster')
        );

        return response()->json([
            'success' => true,
            'message' => 'Materi promosi berhasil ditambahkan dan siap ditayangkan.',
            'data' => (new PromosiResource($promosi))->resolve(),
        ], 201);
    }

    /**
     * Perbarui materi promosi (Admin).
     */
    public function update(PromosiRequest $request, int $id): JsonResponse
    {
        $promosi = Promosi::find($id);

        if (! $promosi) {
            return response()->json([
                'success' => false,
                'message' => 'Data promosi tidak ditemukan.',
            ], 404);
        }

        $updated = $this->promosiService->updatePromotion(
            $promosi,
            $request->validated(),
            $request->file('poster')
        );

        return response()->json([
            'success' => true,
            'message' => 'Data promosi berhasil diperbarui.',
            'data' => (new PromosiResource($updated))->resolve(),
        ]);
    }

    /**
     * Aktifkan atau nonaktifkan penayangan promosi di dashboard pemain (Admin).
     */
    public function toggleStatus(int $id): JsonResponse
    {
        $promosi = Promosi::find($id);

        if (! $promosi) {
            return response()->json([
                'success' => false,
                'message' => 'Data promosi tidak ditemukan.',
            ], 404);
        }

        $updated = $this->promosiService->toggleActiveStatus($promosi);
        $label = $updated->is_active ? 'ditayangkan di Dashboard Pemain' : 'dinonaktifkan dari Dashboard Pemain';

        return response()->json([
            'success' => true,
            'message' => "Promosi \"{$updated->judul}\" berhasil {$label}.",
            'data' => (new PromosiResource($updated))->resolve(),
        ]);
    }

    /**
     * Hapus promosi secara permanen (Admin).
     */
    public function destroy(int $id): JsonResponse
    {
        $promosi = Promosi::find($id);

        if (! $promosi) {
            return response()->json([
                'success' => false,
                'message' => 'Data promosi tidak ditemukan.',
            ], 404);
        }

        $judul = $promosi->judul;
        $this->promosiService->deletePromotion($promosi);

        return response()->json([
            'success' => true,
            'message' => "Promosi \"{$judul}\" berhasil dihapus dari sistem.",
        ]);
    }
}
