import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { getCurrentSession, hashPassword, verifyPassword } from "@/server/auth";

const profileSchema = z.object({
  name: z.string().min(2, "El nombre debe tener al menos 2 caracteres").optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(10, "La nueva contraseña debe tener al menos 10 caracteres").optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const sessionData = await getCurrentSession();
    if (!sessionData) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const body = await req.json();
    const result = profileSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Datos del perfil inválidos", details: result.error.errors },
        { status: 400 }
      );
    }

    const { name, currentPassword, newPassword } = result.data;
    const userId = sessionData.user.id;

    // Actualizar nombre
    if (name) {
      await prisma.user.update({
        where: { id: userId },
        data: { name: name.trim() },
      });
    }

    // Actualizar contraseña si se solicita
    if (newPassword) {
      if (!currentPassword) {
        return NextResponse.json(
          { error: "Debe ingresar su contraseña actual para establecer una nueva" },
          { status: 400 }
        );
      }

      const account = await prisma.account.findFirst({
        where: { userId, providerId: "credentials" },
      });

      if (!account || !account.password || !verifyPassword(currentPassword, account.password)) {
        return NextResponse.json(
          { error: "La contraseña actual es incorrecta" },
          { status: 400 }
        );
      }

      const updatedHash = hashPassword(newPassword);
      await prisma.account.update({
        where: { id: account.id },
        data: { password: updatedHash },
      });
    }

    const updatedUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });

    return NextResponse.json({
      success: true,
      user: updatedUser,
      message: "Perfil actualizado correctamente",
    });
  } catch (error) {
    console.error("Error al actualizar perfil:", error);
    return NextResponse.json(
      { error: "Error interno al actualizar el perfil" },
      { status: 500 }
    );
  }
}
